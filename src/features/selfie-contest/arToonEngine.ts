'use client';

import type { PersonMaskFrame } from './arSegmenter';
import type { ArInkStyle } from './types';

export interface ArToonRenderOptions {
  width: number;
  height: number;
  mirror: boolean;
  useMask: boolean;
  inkStyle: ArInkStyle;
}

const VERTEX_SHADER_SRC = `
attribute vec2 aPosition;
attribute vec2 aTexCoord;
varying vec2 vUv;

void main() {
  vUv = aTexCoord;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

// Hard R Cycles flat-2D adult cartoon shader:
// 1. 4-quadrant Kuwahara smoothing (flat painterly blocks, sharp edges)
// 2. Crisp 4-band cel luminance quantization + saturation punch + shadow halftone
// 3. Sobel internal black ink linework
// 4. MediaPipe person cutout + thick outer black silhouette outline
const FRAGMENT_SHADER_SRC = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D uVideoTex;
uniform sampler2D uMaskTex;
uniform vec2 uTexelSize;
uniform vec2 uMaskTexelSize;
uniform float uMirror;
uniform float uUseMask;
uniform float uInkStrength;
uniform vec2 uResolution;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 kuwahara(vec2 uv, vec2 ts) {
  vec3 m0 = vec3(0.0); vec3 s0 = vec3(0.0);
  vec3 m1 = vec3(0.0); vec3 s1 = vec3(0.0);
  vec3 m2 = vec3(0.0); vec3 s2 = vec3(0.0);
  vec3 m3 = vec3(0.0); vec3 s3 = vec3(0.0);

  for (int j = -2; j <= 0; j++) {
    for (int i = -2; i <= 0; i++) {
      vec3 c = texture2D(uVideoTex, uv + vec2(float(i), float(j)) * ts).rgb;
      m0 += c;
      s0 += c * c;
    }
  }
  for (int j = -2; j <= 0; j++) {
    for (int i = 0; i <= 2; i++) {
      vec3 c = texture2D(uVideoTex, uv + vec2(float(i), float(j)) * ts).rgb;
      m1 += c;
      s1 += c * c;
    }
  }
  for (int j = 0; j <= 2; j++) {
    for (int i = -2; i <= 0; i++) {
      vec3 c = texture2D(uVideoTex, uv + vec2(float(i), float(j)) * ts).rgb;
      m2 += c;
      s2 += c * c;
    }
  }
  for (int j = 0; j <= 2; j++) {
    for (int i = 0; i <= 2; i++) {
      vec3 c = texture2D(uVideoTex, uv + vec2(float(i), float(j)) * ts).rgb;
      m3 += c;
      s3 += c * c;
    }
  }

  float n = 9.0;
  m0 /= n; s0 = abs(s0 / n - m0 * m0);
  m1 /= n; s1 = abs(s1 / n - m1 * m1);
  m2 /= n; s2 = abs(s2 / n - m2 * m2);
  m3 /= n; s3 = abs(s3 / n - m3 * m3);

  float v0 = s0.r + s0.g + s0.b;
  float v1 = s1.r + s1.g + s1.b;
  float v2 = s2.r + s2.g + s2.b;
  float v3 = s3.r + s3.g + s3.b;

  vec3 best = m0;
  float minV = v0;
  if (v1 < minV) { minV = v1; best = m1; }
  if (v2 < minV) { minV = v2; best = m2; }
  if (v3 < minV) { best = m3; }
  return best;
}

float softBand(float x, float edge, float width) {
  return smoothstep(edge - width, edge + width, x);
}

void main() {
  vec2 uv = vUv;
  if (uMirror > 0.5) {
    uv.x = 1.0 - uv.x;
  }

  // 1. Kuwahara smoothed base
  vec3 flatCol = kuwahara(uv, uTexelSize * 1.15);

  // 2. Flat 2D cel luminance quantization (4 crisp bands with subtle AA)
  float lum = luma(flatCol);
  float band =
    0.18 +
    0.24 * softBand(lum, 0.22, 0.03) +
    0.26 * softBand(lum, 0.45, 0.035) +
    0.28 * softBand(lum, 0.72, 0.035);

  vec3 celCol = flatCol * (band / max(lum, 0.045));

  // Saturation boost + slight warm Hard R ink-paper push
  float celLum = luma(celCol);
  celCol = mix(vec3(celLum), celCol, 1.24);
  celCol *= vec3(1.03, 1.0, 0.95);
  celCol = clamp(celCol, 0.0, 1.0);

  // Comic halftone dots in deep shadows
  if (lum < 0.23) {
    vec2 px = gl_FragCoord.xy;
    vec2 cell = fract(px / 7.5) - 0.5;
    float dotDist = length(cell);
    if (dotDist < 0.26) {
      celCol *= 0.72;
    }
  }

  // 3. Sobel internal black ink contours
  vec2 eStep = uTexelSize * (1.25 + 0.35 * uInkStrength);
  float tl = luma(texture2D(uVideoTex, uv + vec2(-eStep.x,  eStep.y)).rgb);
  float tc = luma(texture2D(uVideoTex, uv + vec2(     0.0,  eStep.y)).rgb);
  float tr = luma(texture2D(uVideoTex, uv + vec2( eStep.x,  eStep.y)).rgb);
  float ml = luma(texture2D(uVideoTex, uv + vec2(-eStep.x,      0.0)).rgb);
  float mr = luma(texture2D(uVideoTex, uv + vec2( eStep.x,      0.0)).rgb);
  float bl = luma(texture2D(uVideoTex, uv + vec2(-eStep.x, -eStep.y)).rgb);
  float bc = luma(texture2D(uVideoTex, uv + vec2(     0.0, -eStep.y)).rgb);
  float br = luma(texture2D(uVideoTex, uv + vec2( eStep.x, -eStep.y)).rgb);

  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
  float edgeMag = sqrt(gx * gx + gy * gy);

  float edgeThreshold = mix(0.32, 0.16, clamp(uInkStrength * 0.65, 0.0, 1.0));
  float inkLine = smoothstep(edgeThreshold, edgeThreshold + 0.14, edgeMag);
  vec3 inkColor = vec3(0.035, 0.035, 0.043); // #09090b thick cartoon ink
  vec3 inked = mix(celCol, inkColor, inkLine * 0.92);

  // 4. Optional MediaPipe cutout + thick outer cartoon silhouette outline
  if (uUseMask > 0.5) {
    float m = texture2D(uMaskTex, uv).r;
    float personAlpha = smoothstep(0.42, 0.58, m);

    // Sample 8-way radial neighborhood for thick outer silhouette ink
    float rPx = 3.6 * uInkStrength;
    vec2 rUv = vec2(rPx / max(uResolution.x, 1.0), rPx / max(uResolution.y, 1.0));
    float nMax = m;
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2( rUv.x,     0.0)).r);
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2(-rUv.x,     0.0)).r);
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2(    0.0,  rUv.y)).r);
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2(    0.0, -rUv.y)).r);
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2( rUv.x * 0.7,  rUv.y * 0.7)).r);
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2(-rUv.x * 0.7,  rUv.y * 0.7)).r);
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2( rUv.x * 0.7, -rUv.y * 0.7)).r);
    nMax = max(nMax, texture2D(uMaskTex, uv + vec2(-rUv.x * 0.7, -rUv.y * 0.7)).r);

    float outerAlpha = smoothstep(0.42, 0.58, nMax);
    float outlineMask = clamp(outerAlpha - personAlpha, 0.0, 1.0);
    vec3 finalRgb = mix(inked, inkColor, outlineMask);
    float finalAlpha = max(personAlpha, outerAlpha);

    gl_FragColor = vec4(finalRgb, finalAlpha);
  } else {
    gl_FragColor = vec4(inked, 1.0);
  }
}
`;

function compileShader(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to allocate WebGL shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function inkStrengthValue(style: ArInkStyle): number {
  if (style === 'classic') return 0.75;
  if (style === 'heavy') return 1.35;
  return 1.0;
}

export class ArToonWebGLEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
  private isWebGL2 = false;
  private program: WebGLProgram | null = null;
  private videoTex: WebGLTexture | null = null;
  private maskTex: WebGLTexture | null = null;
  private posBuf: WebGLBuffer | null = null;
  private uvBuf: WebGLBuffer | null = null;
  private fallback2dCtx: CanvasRenderingContext2D | null = null;
  private maskUploadBuffer: Uint8Array | null = null;

  private uVideoTex: WebGLUniformLocation | null = null;
  private uMaskTex: WebGLUniformLocation | null = null;
  private uTexelSize: WebGLUniformLocation | null = null;
  private uMaskTexelSize: WebGLUniformLocation | null = null;
  private uMirror: WebGLUniformLocation | null = null;
  private uUseMask: WebGLUniformLocation | null = null;
  private uInkStrength: WebGLUniformLocation | null = null;
  private uResolution: WebGLUniformLocation | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.initContext();
  }

  private initContext(): void {
    const attrs: WebGLContextAttributes = {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: false,
      depth: false,
      stencil: false,
    };

    const gl2 = this.canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null;
    const gl = gl2 ?? (this.canvas.getContext('webgl', attrs) as WebGLRenderingContext | null);

    if (!gl) {
      this.fallback2dCtx = this.canvas.getContext('2d');
      return;
    }

    this.gl = gl;
    this.isWebGL2 = Boolean(gl2);

    try {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      const prog = gl.createProgram();
      if (!prog) throw new Error('Unable to create WebGL program.');
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const info = gl.getProgramInfoLog(prog) || 'WebGL link failed';
        gl.deleteProgram(prog);
        throw new Error(info);
      }

      this.program = prog;
      gl.useProgram(prog);

      const posLoc = gl.getAttribLocation(prog, 'aPosition');
      const uvLoc = gl.getAttribLocation(prog, 'aTexCoord');

      this.posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      this.uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 0, 0);

      this.videoTex = this.createTexture(gl);
      this.maskTex = this.createTexture(gl);

      this.uVideoTex = gl.getUniformLocation(prog, 'uVideoTex');
      this.uMaskTex = gl.getUniformLocation(prog, 'uMaskTex');
      this.uTexelSize = gl.getUniformLocation(prog, 'uTexelSize');
      this.uMaskTexelSize = gl.getUniformLocation(prog, 'uMaskTexelSize');
      this.uMirror = gl.getUniformLocation(prog, 'uMirror');
      this.uUseMask = gl.getUniformLocation(prog, 'uUseMask');
      this.uInkStrength = gl.getUniformLocation(prog, 'uInkStrength');
      this.uResolution = gl.getUniformLocation(prog, 'uResolution');
    } catch {
      this.gl = null;
      this.program = null;
      this.fallback2dCtx = this.canvas.getContext('2d');
    }
  }

  private createTexture(
    gl: WebGLRenderingContext | WebGL2RenderingContext,
  ): WebGLTexture | null {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  render(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    mask: PersonMaskFrame | null,
    opts: ArToonRenderOptions,
  ): HTMLCanvasElement {
    const srcW =
      source instanceof HTMLVideoElement
        ? source.videoWidth
        : source.width;
    const srcH =
      source instanceof HTMLVideoElement
        ? source.videoHeight
        : source.height;

    const outW = Math.max(1, Math.round(opts.width || srcW || 720));
    const outH = Math.max(1, Math.round(opts.height || srcH || 720));

    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
    }

    const gl = this.gl;
    if (!gl || !this.program || !this.videoTex || !this.maskTex) {
      return this.renderFallback2D(source, outW, outH, opts.mirror);
    }

    if (srcW <= 0 || srcH <= 0) {
      return this.canvas;
    }

    gl.viewport(0, 0, outW, outH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    // Upload source video/image frame
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1i(this.uVideoTex, 0);

    // Upload person segmentation mask if available
    const useMask = Boolean(opts.useMask && mask && mask.width > 0 && mask.height > 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);

    if (useMask && mask) {
      const len = mask.width * mask.height;
      const uploadSlice =
        mask.data.length === len
          ? mask.data
          : mask.data.subarray(0, len);

      if (this.isWebGL2) {
        const gl2 = gl as WebGL2RenderingContext;
        gl2.texImage2D(
          gl2.TEXTURE_2D,
          0,
          gl2.R8,
          mask.width,
          mask.height,
          0,
          gl2.RED,
          gl2.UNSIGNED_BYTE,
          uploadSlice,
        );
      } else {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.LUMINANCE,
          mask.width,
          mask.height,
          0,
          gl.LUMINANCE,
          gl.UNSIGNED_BYTE,
          uploadSlice,
        );
      }
      gl.uniform2f(this.uMaskTexelSize, 1 / mask.width, 1 / mask.height);
    } else {
      if (!this.maskUploadBuffer) {
        this.maskUploadBuffer = new Uint8Array([255]);
      }
      if (this.isWebGL2) {
        const gl2 = gl as WebGL2RenderingContext;
        gl2.texImage2D(
          gl2.TEXTURE_2D,
          0,
          gl2.R8,
          1,
          1,
          0,
          gl2.RED,
          gl2.UNSIGNED_BYTE,
          this.maskUploadBuffer,
        );
      } else {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.LUMINANCE,
          1,
          1,
          0,
          gl.LUMINANCE,
          gl.UNSIGNED_BYTE,
          this.maskUploadBuffer,
        );
      }
      gl.uniform2f(this.uMaskTexelSize, 1, 1);
    }

    gl.uniform1i(this.uMaskTex, 1);
    gl.uniform2f(this.uTexelSize, 1 / outW, 1 / outH);
    gl.uniform1f(this.uMirror, opts.mirror ? 1 : 0);
    gl.uniform1f(this.uUseMask, useMask ? 1 : 0);
    gl.uniform1f(this.uInkStrength, inkStrengthValue(opts.inkStyle));
    gl.uniform2f(this.uResolution, outW, outH);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }

  private renderFallback2D(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    outW: number,
    outH: number,
    mirror: boolean,
  ): HTMLCanvasElement {
    const ctx = this.fallback2dCtx ?? this.canvas.getContext('2d');
    if (!ctx) return this.canvas;
    this.fallback2dCtx = ctx;

    ctx.save();
    ctx.clearRect(0, 0, outW, outH);
    if (mirror) {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.filter = 'contrast(1.25) saturate(1.2)';
    ctx.drawImage(source, 0, 0, outW, outH);
    ctx.restore();
    ctx.filter = 'none';
    return this.canvas;
  }

  dispose(): void {
    const gl = this.gl;
    if (gl) {
      if (this.videoTex) gl.deleteTexture(this.videoTex);
      if (this.maskTex) gl.deleteTexture(this.maskTex);
      if (this.posBuf) gl.deleteBuffer(this.posBuf);
      if (this.uvBuf) gl.deleteBuffer(this.uvBuf);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.gl = null;
    this.program = null;
    this.videoTex = null;
    this.maskTex = null;
  }
}
