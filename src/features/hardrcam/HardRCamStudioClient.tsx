'use client';

import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  CloudUpload,
  Download,
  Eye,
  EyeOff,
  Mic,
  Radio,
  RefreshCw,
  Share2,
  Square,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SsoSignInButtons } from '@/components/auth/SsoSignInButtons';
import { getSupabaseBrowserAuthClient } from '@/lib/supabaseClient';
import { preloadArAssets } from '../selfie-contest/selfieCanvasRenderer';
import { HardRCamFaceTracker } from './faceTracker';
import { drawHardRCamFrame } from './puppetRenderer';
import {
  HARDRCAM_RIG_VERSION,
  STUDIO_BACKDROPS,
  STUDIO_CHARACTER_RIGS,
  type StudioCharacterId,
  type StudioMotionFrame,
  type StudioMotionTrack,
  type StudioSessionRecord,
  type VisemeCode,
} from './types';
import {
  playSyncSlateBeep,
  type StudioPeerState,
  type StudioTakeStartCommand,
  useStudioSync,
} from './useStudioSync';

interface HardRCamStudioClientProps {
  characterId: StudioCharacterId;
  initialRoomCode: string | null;
}

interface LocalTakeArtifact {
  videoBlob: Blob | null;
  videoExt: string;
  previewUrl: string | null;
  motionTrack: StudioMotionTrack;
  motionJson: string;
}

function pickSupportedVideoMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function extFromMime(mime: string, fallback: string): string {
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('webm')) return 'webm';
  return fallback;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HardRCamStudioClient({
  characterId,
  initialRoomCode,
}: HardRCamStudioClientProps) {
  const rig = STUDIO_CHARACTER_RIGS[characterId];

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [actorName, setActorName] = useState('Cast Member');
  const [userId, setUserId] = useState<string | null>(null);

  const [session, setSession] = useState<StudioSessionRecord | null>(null);
  const [backdropId, setBackdropId] = useState('service_bay');
  const [moodId, setMoodId] = useState(rig.moods[0].id);
  const [takeNumber, setTakeNumber] = useState(1);
  const [showWatermark, setShowWatermark] = useState(!initialRoomCode);
  const [autoUpload, setAutoUpload] = useState(true);
  const [hostSlateBeep, setHostSlateBeep] = useState(true);
  const [rawVoiceMic, setRawVoiceMic] = useState(true);
  const [miniPip, setMiniPip] = useState(false);

  const [camActive, setCamActive] = useState(false);
  const [camLoading, setCamLoading] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [faceDetected, setFaceDetected] = useState(false);
  const [liveViseme, setLiveViseme] = useState<VisemeCode>('X');
  const [micLevel, setMicLevel] = useState(0);

  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastTake, setLastTake] = useState<LocalTakeArtifact | null>(null);
  const [assetsTick, setAssetsTick] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<HardRCamFaceTracker | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const lastPreviewUrlRef = useRef<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const motionFramesRef = useRef<StudioMotionFrame[]>([]);
  const recMetaRef = useRef<{
    takeNumber: number;
    scheduledStartMs: number;
    actualStartMs: number;
    backdropId: string;
    lastFramePushPerf: number;
  } | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const isHostInitiatedRef = useRef(false);

  const stateRef = useRef({
    characterId,
    moodId,
    backdropId,
    showWatermark,
    isRecording,
    autoUpload,
    actorName,
    takeNumber,
    session,
    accessToken,
  });

  useEffect(() => {
    stateRef.current = {
      characterId,
      moodId,
      backdropId,
      showWatermark,
      isRecording,
      autoUpload,
      actorName,
      takeNumber,
      session,
      accessToken,
    };
  }, [
    characterId,
    moodId,
    backdropId,
    showWatermark,
    isRecording,
    autoUpload,
    actorName,
    takeNumber,
    session,
    accessToken,
  ]);

  // Preload rig portraits and all studio backdrops
  useEffect(() => {
    let cancelled = false;
    const urls = [
      ...rig.moods.map((m) => m.portraitUrl),
      ...STUDIO_BACKDROPS.map((b) => b.imageUrl),
    ];
    void preloadArAssets(urls).then(() => {
      if (!cancelled) setAssetsTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [rig]);

  // Clean up local preview blob URL on unmount
  useEffect(() => {
    return () => {
      if (lastPreviewUrlRef.current) {
        URL.revokeObjectURL(lastPreviewUrlRef.current);
      }
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const client = getSupabaseBrowserAuthClient();
    if (!client) {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (!cancelled) setAuthReady(true);
      });
      return () => {
        cancelled = true;
      };
    }

    let mounted = true;
    void client.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setAccessToken(data.session?.access_token ?? null);
      setAuthReady(true);
    });

    const { data: sub } = client.auth.onAuthStateChange((_evt, sess) => {
      if (!mounted) return;
      setAccessToken(sess?.access_token ?? null);
      setAuthReady(true);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Verify cast access + resolve room session
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;

    const verify = async () => {
      try {
        const res = await fetch('/api/studio/access', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const json = (await res.json()) as {
          authorized?: boolean;
          error?: string;
          user?: { userId: string; actorName: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.authorized || !json.user) {
          setAuthorized(false);
          setAuthError(json.error ?? 'Cast access required.');
          return;
        }
        setAuthorized(true);
        setAuthError(null);
        setUserId(json.user.userId);
        setActorName(json.user.actorName);

        if (initialRoomCode) {
          const sessRes = await fetch('/api/studio/sessions', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (sessRes.ok && !cancelled) {
            const sessJson = (await sessRes.json()) as {
              sessions?: StudioSessionRecord[];
            };
            const found = (sessJson.sessions ?? []).find(
              (s) => s.room_code === initialRoomCode.toUpperCase(),
            );
            if (found) {
              setSession(found);
              setBackdropId(found.backdrop_id || 'service_bay');
              const takesRes = await fetch(
                `/api/studio/takes?sessionId=${found.id}`,
                { headers: { Authorization: `Bearer ${accessToken}` } },
              );
              if (takesRes.ok && !cancelled) {
                const tJson = (await takesRes.json()) as {
                  takes?: Array<{ take_number: number }>;
                };
                const maxTake = (tJson.takes ?? []).reduce(
                  (m, item) => Math.max(m, item.take_number || 0),
                  0,
                );
                if (maxTake > 0) {
                  setTakeNumber(maxTake + 1);
                }
              }
            }
          }
        }
      } catch {
        if (!cancelled) {
          setAuthError('Unable to verify cast studio access.');
        }
      }
    };

    void verify();
    return () => {
      cancelled = true;
    };
  }, [accessToken, initialRoomCode]);

  const clockOffsetRef = useRef(0);

  const uploadTakeArtifact = useCallback(async (artifact: LocalTakeArtifact) => {
    const s = stateRef.current;
    if (!s.accessToken) {
      setUploadError('Not signed in — tap Save 9:16 Clip to Phone instead.');
      return;
    }

    const targetSessionId = s.session?.id ?? 'solo';
    setUploading(true);
    setUploadError(null);
    setUploadStatus('Requesting secure studio upload...');

    try {
      const urlRes = await fetch('/api/studio/takes/upload-url', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${s.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId: targetSessionId,
          takeNumber: artifact.motionTrack.takeNumber,
          characterId: artifact.motionTrack.characterId,
          includeAudio: false,
          includeVideo: Boolean(artifact.videoBlob),
          videoExt: artifact.videoExt,
        }),
      });

      const urls = (await urlRes.json()) as {
        ok?: boolean;
        sessionId?: string;
        error?: string;
        motion?: { path: string; token: string };
        video?: { path: string; token: string } | null;
      };

      if (!urlRes.ok || !urls.motion || !urls.sessionId) {
        setUploadStatus(null);
        setUploadError(urls.error ?? 'Failed to get studio upload URL.');
        return;
      }

      const client = getSupabaseBrowserAuthClient();
      if (!client) {
        setUploadStatus(null);
        setUploadError('Supabase client unavailable for upload.');
        return;
      }

      setUploadStatus('Uploading motion & 9:16 clip...');

      const motionBlob = new Blob([artifact.motionJson], {
        type: 'application/json',
      });

      const motionUp = await client.storage
        .from('studio-takes')
        .uploadToSignedUrl(urls.motion.path, urls.motion.token, motionBlob, {
          contentType: 'application/json',
        });
      if (motionUp.error) {
        setUploadStatus(null);
        setUploadError(`Motion upload error: ${motionUp.error.message}`);
        return;
      }

      if (urls.video && artifact.videoBlob) {
        const videoUp = await client.storage
          .from('studio-takes')
          .uploadToSignedUrl(
            urls.video.path,
            urls.video.token,
            artifact.videoBlob,
            {
              contentType:
                artifact.videoBlob.type || `video/${artifact.videoExt}`,
            },
          );
        if (videoUp.error) {
          setUploadStatus(null);
          setUploadError(`Video upload error: ${videoUp.error.message}`);
          return;
        }
      }

      const saveRes = await fetch('/api/studio/takes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${s.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId: urls.sessionId,
          takeNumber: artifact.motionTrack.takeNumber,
          characterId: artifact.motionTrack.characterId,
          actorName: artifact.motionTrack.actorName,
          scheduledStartMs: artifact.motionTrack.scheduledStartMs,
          actualStartMs: artifact.motionTrack.actualStartMs,
          clockOffsetMs: artifact.motionTrack.clockOffsetMs,
          durationMs: artifact.motionTrack.durationMs,
          backdropId: artifact.motionTrack.backdropId,
          audioStoragePath: null,
          audioMime: null,
          videoStoragePath: urls.video?.path ?? null,
          videoMime: artifact.videoBlob?.type ?? null,
          motionStoragePath: urls.motion.path,
          frameCount: artifact.motionTrack.frames.length,
        }),
      });

      if (!saveRes.ok) {
        const errJson = (await saveRes.json()) as { error?: string };
        setUploadStatus(null);
        setUploadError(errJson.error ?? 'Saved files, but metadata failed.');
        return;
      }

      const vaultLabel = s.session ? s.session.room_code : 'SOLO-VAULT';
      setUploadStatus(
        `Saved Take #${artifact.motionTrack.takeNumber} (${artifact.motionTrack.characterId.toUpperCase()}) to ${vaultLabel}!`,
      );
    } catch (err) {
      setUploadStatus(null);
      setUploadError(
        err instanceof Error ? err.message : 'Network error uploading take.',
      );
    } finally {
      setUploading(false);
    }
  }, []);

  const finishRecordingAndPackage = useCallback(
    async (videoBlob: Blob | null, videoMime: string) => {
      const meta = recMetaRef.current;
      recMetaRef.current = null;
      if (!meta) return;

      const s = stateRef.current;
      const frames = motionFramesRef.current;
      const durationMs =
        frames.length > 0
          ? frames[frames.length - 1].tMs
          : Math.max(0, Date.now() + clockOffsetRef.current - meta.actualStartMs);

      const track: StudioMotionTrack = {
        version: 1,
        rigVersion: HARDRCAM_RIG_VERSION,
        sessionId: s.session?.id ?? null,
        roomCode: s.session?.room_code ?? 'SOLO-VAULT',
        episodeSlug: s.session?.episode_slug ?? 'Solo_Social',
        takeNumber: meta.takeNumber,
        characterId: s.characterId,
        actorName: s.actorName,
        backdropId: meta.backdropId,
        scheduledStartMs: meta.scheduledStartMs,
        actualStartMs: meta.actualStartMs,
        clockOffsetMs: clockOffsetRef.current,
        durationMs,
        fps: 30,
        frames,
      };

      if (lastPreviewUrlRef.current) {
        URL.revokeObjectURL(lastPreviewUrlRef.current);
        lastPreviewUrlRef.current = null;
      }
      const previewUrl = videoBlob ? URL.createObjectURL(videoBlob) : null;
      lastPreviewUrlRef.current = previewUrl;

      const artifact: LocalTakeArtifact = {
        videoBlob,
        videoExt: extFromMime(videoMime, 'webm'),
        previewUrl,
        motionTrack: track,
        motionJson: JSON.stringify(track, null, 2),
      };

      setLastTake(artifact);
      setTakeNumber((n) => n + 1);

      if (s.autoUpload && s.accessToken) {
        await uploadTakeArtifact(artifact);
      } else {
        setUploadStatus(
          'Clip ready locally! Preview below or tap Upload to Vault.',
        );
      }
    },
    [uploadTakeArtifact],
  );

  const beginLocalRecording = useCallback(
    (cmd: StudioTakeStartCommand) => {
      const stream = streamRef.current;
      const canvas = canvasRef.current;
      if (!stream || !canvas || stateRef.current.isRecording) return;

      const actualStartMs = Date.now() + clockOffsetRef.current;
      if (cmd.playSlateBeep && isHostInitiatedRef.current) {
        playSyncSlateBeep();
      }
      isHostInitiatedRef.current = false;

      motionFramesRef.current = [];
      videoChunksRef.current = [];
      recMetaRef.current = {
        takeNumber: cmd.takeNumber,
        scheduledStartMs: cmd.scheduledStartMs,
        actualStartMs,
        backdropId: stateRef.current.backdropId,
        lastFramePushPerf: 0,
      };

      const audioTracks = stream.getAudioTracks();
      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioTracks,
      ]);

      const videoMime = pickSupportedVideoMime();
      let rec: MediaRecorder;
      try {
        rec = videoMime
          ? new MediaRecorder(combinedStream, {
              mimeType: videoMime,
              videoBitsPerSecond: 2_600_000,
              audioBitsPerSecond: 128_000,
            })
          : new MediaRecorder(combinedStream);
      } catch {
        rec = new MediaRecorder(combinedStream);
      }

      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          videoChunksRef.current.push(e.data);
        }
      };
      rec.onstop = () => {
        const finalMime = rec.mimeType || videoMime || 'video/mp4';
        const videoBlob =
          videoChunksRef.current.length > 0
            ? new Blob(videoChunksRef.current, { type: finalMime })
            : null;
        void finishRecordingAndPackage(videoBlob, finalMime);
      };

      recorderRef.current = rec;
      rec.start(500);
      setElapsedMs(0);
      setUploadStatus(null);
      setUploadError(null);
      setIsRecording(true);
    },
    [finishRecordingAndPackage],
  );

  const stopLocalRecording = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdownSec(null);
    }
    setIsRecording(false);
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    } catch {
      // Ignore stop error
    }
  }, []);

  const handleRemoteStartTake = useCallback(
    (cmd: StudioTakeStartCommand) => {
      if (!streamRef.current) {
        setCamError('Start Cam & Mic first so this phone records the take!');
        return;
      }
      setTakeNumber(cmd.takeNumber);

      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }

      const checkCountdown = () => {
        const nowSynced = Date.now() + clockOffsetRef.current;
        const remainingMs = cmd.scheduledStartMs - nowSynced;
        if (remainingMs <= 15) {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdownSec(null);
          beginLocalRecording(cmd);
        } else {
          setCountdownSec(Math.ceil(remainingMs / 1000));
        }
      };

      checkCountdown();
      countdownTimerRef.current = window.setInterval(checkCountdown, 40);
    },
    [beginLocalRecording],
  );

  const peerState: StudioPeerState = uploading
    ? 'uploading'
    : isRecording
      ? 'recording'
      : countdownSec !== null
        ? 'countdown'
        : camActive
          ? 'ready'
          : 'idle';

  const {
    connected: roomConnected,
    peers,
    clockOffsetMs,
    rttMs,
    syncingClock,
    calibrateClock,
    getSyncedServerNowMs,
    broadcastStartTake,
    broadcastStopTake,
    broadcastBackdrop,
  } = useStudioSync({
    roomCode: session?.room_code ?? null,
    userId,
    actorName,
    characterId,
    peerState,
    onStartTakeCommand: handleRemoteStartTake,
    onStopTakeCommand: stopLocalRecording,
    onBackdropCommand: (bg) => setBackdropId(bg),
  });

  useEffect(() => {
    clockOffsetRef.current = clockOffsetMs;
  }, [clockOffsetMs]);

  const stopCamAndAudio = useCallback(() => {
    stopLocalRecording();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setCamActive(false);
    setFaceDetected(false);
  }, [stopLocalRecording]);

  useEffect(() => {
    return () => {
      stopCamAndAudio();
      trackerRef.current?.dispose();
      trackerRef.current = null;
    };
  }, [stopCamAndAudio]);

  const startCamAndMic = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCamError('Camera & microphone require HTTPS or localhost on this device.');
      return;
    }

    setCamLoading(true);
    setCamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 480 },
          height: { ideal: 640 },
        },
        audio: {
          echoCancellation: !rawVoiceMic,
          noiseSuppression: !rawVoiceMic,
          autoGainControl: !rawVoiceMic,
          sampleRate: 48000,
        },
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const aCtx = new AudioCtx();
          const source = aCtx.createMediaStreamSource(stream);
          const analyser = aCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          audioCtxRef.current = aCtx;
          analyserRef.current = analyser;
          audioDataRef.current = new Uint8Array(analyser.frequencyBinCount);
        }
      } catch {
        // Non-fatal audio analyser failure
      }

      if (!trackerRef.current) {
        trackerRef.current = new HardRCamFaceTracker();
      }
      await trackerRef.current.init();
      setCamActive(true);
    } catch (err) {
      stopCamAndAudio();
      setCamError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera/Mic permission denied. Allow access in Safari/Chrome settings.'
          : 'Unable to start camera or face tracker.',
      );
    } finally {
      setCamLoading(false);
    }
  };

  // Main 30fps Puppet Render + Stabilized Motion Capture Loop (runs only while camera is active)
  useEffect(() => {
    if (!camActive) return;

    let rafId: number | null = null;
    let smoothedRoll = 0;
    let smoothedYaw = 0;
    let smoothedJaw = 0;
    let smoothedGazeX = 0;
    let smoothedGazeY = 0;
    let smoothedBrowL = 0;
    let smoothedBrowR = 0;
    let browBaseL = 0;
    let browBaseR = 0;
    let micNoiseFloor = 0.02;
    let lastUiTick = 0;
    let lastAutoBlinkPerf = performance.now();
    let lastGoodFacePerf = 0;
    let lastGoodPose = {
      headRoll: 0,
      headYaw: 0,
      headPitch: 0,
      eyeGazeX: 0,
      eyeGazeY: 0,
      browL: 0,
      browR: 0,
    };
    let blinkBaseline = 0.22;
    let isBlinking = false;
    let blinkHoldUntilPerf = 0;
    let smoothedBlink = 0;
    let currentViseme: VisemeCode = 'X';
    let lastVisemeChangePerf = 0;
    let xCandidateSincePerf = 0;

    const renderLoop = (nowPerf: number) => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const s = stateRef.current;

      if (canvas) {
        if (canvas.width !== 720 || canvas.height !== 1280) {
          canvas.width = 720;
          canvas.height = 1280;
        }

        // Measure mic RMS & update adaptive noise floor for fallback-only lip-sync
        let rms = 0;
        if (analyserRef.current && audioDataRef.current) {
          analyserRef.current.getByteTimeDomainData(audioDataRef.current);
          let sum = 0;
          const buf = audioDataRef.current;
          for (let i = 0; i < buf.length; i++) {
            const norm = (buf[i] - 128) / 128;
            sum += norm * norm;
          }
          rms = Math.sqrt(sum / buf.length);
        }
        if (rms < micNoiseFloor + 0.09) {
          micNoiseFloor = micNoiseFloor * 0.97 + rms * 0.03;
        }
        const audioThreshold = micNoiseFloor + 0.045;
        const audioDrive =
          rms > audioThreshold ? Math.min(0.55, (rms - audioThreshold) * 4.0) : 0;

        const sample =
          video && trackerRef.current
            ? trackerRef.current.detectFrame(video, nowPerf)
            : null;
        const detected = Boolean(sample?.detected);

        let headRoll = 0;
        let headYaw = 0;
        let headPitch = 0;
        let browUp = 0;
        let browDown = 0;
        let rawGazeX = 0;
        let rawGazeY = 0;
        let rawBrowL = 0;
        let rawBrowR = 0;

        if (sample?.detected) {
          if (Math.abs(sample.browL - browBaseL) < 0.22) {
            browBaseL = browBaseL * 0.99 + sample.browL * 0.01;
          }
          if (Math.abs(sample.browR - browBaseR) < 0.22) {
            browBaseR = browBaseR * 0.99 + sample.browR * 0.01;
          }

          rawGazeX = sample.eyeGazeX;
          rawGazeY = sample.eyeGazeY;
          rawBrowL = Math.max(-1, Math.min(1, sample.browL - browBaseL));
          rawBrowR = Math.max(-1, Math.min(1, sample.browR - browBaseR));

          lastGoodFacePerf = nowPerf;
          lastGoodPose = {
            headRoll: sample.headRoll,
            headYaw: sample.headYaw,
            headPitch: sample.headPitch,
            eyeGazeX: rawGazeX,
            eyeGazeY: rawGazeY,
            browL: rawBrowL,
            browR: rawBrowR,
          };
          headRoll = sample.headRoll;
          headYaw = sample.headYaw;
          headPitch = sample.headPitch;
          browUp = sample.browUp;
          browDown = sample.browDown;

          // Adaptive resting-eye baseline + hysteresis blink detection
          const rawBlinkAvg = (sample.blinkL + sample.blinkR) * 0.5;
          if (!isBlinking && rawBlinkAvg < 0.58) {
            blinkBaseline = blinkBaseline * 0.985 + rawBlinkAvg * 0.015;
          }
          if (!isBlinking && rawBlinkAvg > Math.max(0.58, blinkBaseline + 0.26)) {
            isBlinking = true;
            blinkHoldUntilPerf = nowPerf + 115;
            lastAutoBlinkPerf = nowPerf;
          } else if (
            isBlinking &&
            nowPerf >= blinkHoldUntilPerf &&
            rawBlinkAvg < Math.max(0.44, blinkBaseline + 0.14)
          ) {
            isBlinking = false;
          }
        } else {
          if (nowPerf - lastGoodFacePerf < 350) {
            headRoll = lastGoodPose.headRoll;
            headYaw = lastGoodPose.headYaw;
            headPitch = lastGoodPose.headPitch;
            rawGazeX = lastGoodPose.eyeGazeX;
            rawGazeY = lastGoodPose.eyeGazeY;
            rawBrowL = lastGoodPose.browL;
            rawBrowR = lastGoodPose.browR;
          }
          if (isBlinking && nowPerf >= blinkHoldUntilPerf) {
            isBlinking = false;
          }
        }

        // Gentle automatic natural blink every ~4.2s if actor hasn't blinked
        if (!isBlinking && nowPerf - lastAutoBlinkPerf > 4200) {
          isBlinking = true;
          blinkHoldUntilPerf = nowPerf + 125;
          lastAutoBlinkPerf = nowPerf;
        }

        const targetBlink = isBlinking ? 1 : 0;
        smoothedBlink = smoothedBlink * 0.4 + targetBlink * 0.6;
        if (smoothedBlink < 0.05) smoothedBlink = 0;
        else if (smoothedBlink > 0.95) smoothedBlink = 1;
        const blinkL = smoothedBlink;
        const blinkR = smoothedBlink;

        // Pure visual lip-sync when face is tracked (immune to loud engine/background noise!)
        const targetJaw = sample?.detected ? sample.jawOpen : audioDrive;
        smoothedJaw =
          targetJaw > smoothedJaw
            ? smoothedJaw * 0.48 + targetJaw * 0.52
            : smoothedJaw * 0.74 + targetJaw * 0.26;
        if (smoothedJaw < 0.02) smoothedJaw = 0;

        let candidateViseme: VisemeCode;
        if (smoothedJaw < 0.055) {
          candidateViseme = 'X';
        } else if (
          sample?.detected &&
          (sample.viseme === 'E' || sample.viseme === 'F') &&
          smoothedJaw >= 0.055
        ) {
          candidateViseme = sample.viseme;
        } else if (smoothedJaw >= 0.26) {
          candidateViseme = 'D';
        } else if (smoothedJaw >= 0.14) {
          candidateViseme = 'C';
        } else {
          candidateViseme = 'B';
        }

        if (candidateViseme !== 'X') {
          xCandidateSincePerf = 0;
          if (currentViseme === 'X') {
            currentViseme = candidateViseme;
            lastVisemeChangePerf = nowPerf;
          } else if (
            candidateViseme !== currentViseme &&
            nowPerf - lastVisemeChangePerf >= 50
          ) {
            currentViseme = candidateViseme;
            lastVisemeChangePerf = nowPerf;
          }
        } else if (currentViseme !== 'X') {
          if (xCandidateSincePerf === 0) {
            xCandidateSincePerf = nowPerf;
          } else if (nowPerf - xCandidateSincePerf >= 50) {
            currentViseme = 'X';
            lastVisemeChangePerf = nowPerf;
            xCandidateSincePerf = 0;
          }
        }
        const viseme = currentViseme;

        smoothedRoll = smoothedRoll * 0.72 + headRoll * 0.28;
        smoothedYaw = smoothedYaw * 0.72 + headYaw * 0.28;
        smoothedGazeX = smoothedGazeX * 0.58 + rawGazeX * 0.42;
        smoothedGazeY = smoothedGazeY * 0.58 + rawGazeY * 0.42;
        smoothedBrowL = smoothedBrowL * 0.62 + rawBrowL * 0.38;
        smoothedBrowR = smoothedBrowR * 0.62 + rawBrowR * 0.38;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          drawHardRCamFrame(ctx, 720, 1280, {
            characterId: s.characterId,
            moodId: s.moodId,
            backdropId: s.backdropId,
            viseme,
            jawOpen: smoothedJaw,
            blinkL,
            blinkR,
            browUp,
            browDown,
            eyeGazeX: smoothedGazeX,
            eyeGazeY: smoothedGazeY,
            browL: smoothedBrowL,
            browR: smoothedBrowR,
            headRoll: smoothedRoll,
            headYaw: smoothedYaw,
            showWatermark: s.showWatermark,
          });
        }

        const meta = recMetaRef.current;
        if (s.isRecording && meta) {
          if (nowPerf - meta.lastFramePushPerf >= 30) {
            meta.lastFramePushPerf = nowPerf;
            const tMs = Math.max(
              0,
              Date.now() + clockOffsetRef.current - meta.actualStartMs,
            );
            motionFramesRef.current.push({
              tMs,
              viseme,
              blinkL: Number(blinkL.toFixed(3)),
              blinkR: Number(blinkR.toFixed(3)),
              eyeGazeX: Number(smoothedGazeX.toFixed(3)),
              eyeGazeY: Number(smoothedGazeY.toFixed(3)),
              browL: Number(smoothedBrowL.toFixed(3)),
              browR: Number(smoothedBrowR.toFixed(3)),
              jawOpen: Number(smoothedJaw.toFixed(3)),
              headRoll: Number(smoothedRoll.toFixed(4)),
              headYaw: Number(smoothedYaw.toFixed(4)),
              headPitch: Number(headPitch.toFixed(4)),
              mood: s.moodId,
            });
          }
        }

        if (nowPerf - lastUiTick > 100) {
          lastUiTick = nowPerf;
          setFaceDetected(detected);
          setLiveViseme(viseme);
          setMicLevel(Math.min(1, rms * 6));
          if (s.isRecording && recMetaRef.current) {
            setElapsedMs(
              Math.max(
                0,
                Date.now() +
                  clockOffsetRef.current -
                  recMetaRef.current.actualStartMs,
              ),
            );
          }
        }
      }

      rafId = window.requestAnimationFrame(renderLoop);
    };

    rafId = window.requestAnimationFrame(renderLoop);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [camActive]);

  // Idle canvas preview redraw when camera is off
  useEffect(() => {
    if (camActive || !canvasRef.current) return;
    const canvas = canvasRef.current;
    if (canvas.width !== 720 || canvas.height !== 1280) {
      canvas.width = 720;
      canvas.height = 1280;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      drawHardRCamFrame(ctx, 720, 1280, {
        characterId,
        moodId,
        backdropId,
        viseme: 'X',
        jawOpen: 0,
        blinkL: 0,
        blinkR: 0,
        browUp: 0,
        browDown: 0,
        eyeGazeX: 0,
        eyeGazeY: 0,
        browL: 0,
        browR: 0,
        headRoll: 0,
        headYaw: 0,
        showWatermark,
      });
    }
  }, [camActive, characterId, moodId, backdropId, showWatermark, assetsTick]);

  const handleSaveClipToPhone = async () => {
    if (!lastTake?.videoBlob) return;
    const filename = `${lastTake.motionTrack.characterId}-take-${lastTake.motionTrack.takeNumber}.${lastTake.videoExt}`;
    const file = new File([lastTake.videoBlob], filename, {
      type: lastTake.videoBlob.type || 'video/mp4',
    });
    const nav = navigator as Navigator & {
      canShare?: (d: ShareData) => boolean;
    };
    if (
      typeof nav.share === 'function' &&
      typeof nav.canShare === 'function' &&
      nav.canShare({ files: [file] })
    ) {
      try {
        await nav.share({
          title: `HardRCam ${rig.displayName} Clip`,
          files: [file],
        });
        return;
      } catch {
        // Fallback to download
      }
    }

    const url = URL.createObjectURL(lastTake.videoBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleDownloadMotion = () => {
    if (!lastTake) return;
    const blob = new Blob([lastTake.motionJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${lastTake.motionTrack.characterId}-take-${lastTake.motionTrack.takeNumber}-motion.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleSyncedRecordClick = () => {
    if (!camActive) return;
    isHostInitiatedRef.current = true;
    void broadcastStartTake(takeNumber, backdropId, hostSlateBeep, 3500);
  };

  const handleSoloRecordClick = () => {
    if (!camActive) return;
    isHostInitiatedRef.current = false;
    const now = getSyncedServerNowMs();
    beginLocalRecording({
      takeNumber,
      scheduledStartMs: now,
      backdropId,
      playSlateBeep: false,
      issuedBy: actorName,
    });
  };

  return (
    <main className="min-h-dvh bg-stone-950 px-2.5 py-3 text-black sm:px-5 sm:py-5">
      <div className="mx-auto max-w-4xl space-y-3">
        {/* Top Compact Studio Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-3 border-black bg-amber-50 px-3 py-2 shadow-[4px_4px_0px_#000]">
          <div className="flex items-center gap-2">
            <Link
              href="/studio"
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border-2 border-black bg-amber-300 px-2.5 text-xs font-black uppercase hover:bg-amber-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Lobby
            </Link>
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-[10px] font-black uppercase text-zinc-600">
                  {session ? `ROOM: ${session.room_code}` : 'SOLO VAULT MODE'}
                </p>
                <span className="rounded border border-black bg-emerald-300 px-1 py-0 text-[9px] font-black uppercase text-black">
                  RIG {HARDRCAM_RIG_VERSION.toUpperCase()}
                </span>
              </div>
              <h1 className="text-sm font-black uppercase sm:text-base">
                HardRCam • {rig.displayName}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              ['dick', 'v', 'scooter', 'dynabro'] as StudioCharacterId[]
            ).map((cid) => {
              const targetHref = session
                ? `/studio/${cid}?room=${encodeURIComponent(session.room_code)}`
                : `/studio/${cid}`;
              return (
                <Link
                  key={cid}
                  href={targetHref}
                  className={`rounded-lg border-2 border-black px-2 py-1 text-[10px] font-black uppercase ${
                    cid === characterId
                      ? 'bg-zinc-900 text-amber-300'
                      : 'bg-white text-black hover:bg-amber-100'
                  }`}
                >
                  {STUDIO_CHARACTER_RIGS[cid].displayName}
                </Link>
              );
            })}
          </div>
        </header>

        {!authReady ? (
          <div className="rounded-2xl border-3 border-black bg-white p-6 text-center text-xs font-black uppercase">
            Checking session...
          </div>
        ) : !accessToken ? (
          <div className="rounded-2xl border-3 border-black bg-white p-5">
            <h2 className="text-base font-black uppercase">
              Sign In to Record as {rig.displayName}
            </h2>
            <div className="mt-3 max-w-md rounded-xl border-2 border-black bg-amber-50 p-3">
              <SsoSignInButtons compact />
            </div>
          </div>
        ) : !authorized && authError ? (
          <div className="rounded-2xl border-3 border-red-800 bg-red-100 p-4 text-xs font-black text-red-900">
            {authError}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-12">
            {/* Left / Center: 9:16 Live Puppet Stage & Record Action */}
            <div className="space-y-2.5 md:col-span-6">
              {session ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-black bg-zinc-900 px-3 py-2 text-white">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded border border-black px-1.5 py-0.5 text-[10px] font-black uppercase ${
                        roomConnected
                          ? 'bg-emerald-400 text-black'
                          : 'bg-amber-300 text-black'
                      }`}
                    >
                      <Radio className="h-3 w-3" aria-hidden="true" />
                      {roomConnected ? 'SYNCED' : 'CONNECTING'}
                    </span>
                    {peers.map((p) => (
                      <span
                        key={p.userId}
                        className={`rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] font-black uppercase ${
                          p.state === 'recording'
                            ? 'bg-red-600 text-white'
                            : p.state === 'ready'
                              ? 'bg-emerald-900 text-emerald-200'
                              : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {STUDIO_CHARACTER_RIGS[p.characterId]?.displayName ||
                          p.characterId}{' '}
                        • {p.state}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void calibrateClock()}
                    disabled={syncingClock}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300 hover:bg-zinc-700"
                  >
                    <RefreshCw
                      className={`h-2.5 w-2.5 ${syncingClock ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {rttMs !== null ? `±${Math.round(rttMs / 2)}ms` : 'Sync'}
                  </button>
                </div>
              ) : null}

              {/* 9:16 Puppet Canvas + In-Viewport Self-Cam PiP (prevents iOS Safari freeze!) */}
              <div className="relative flex justify-center overflow-hidden rounded-3xl border-4 border-black bg-zinc-900 p-2 shadow-[6px_6px_0px_#000]">
                <canvas
                  ref={canvasRef}
                  aria-label={`HardRCam live puppet stage for ${rig.displayName}`}
                  className="max-h-[58dvh] w-auto rounded-2xl border-2 border-black object-contain"
                />

                {/* Visible in-viewport Self-Cam PiP so iOS Safari never throttles frames */}
                <div
                  className={`absolute right-3.5 bottom-3.5 overflow-hidden rounded-xl border-2 border-black bg-black shadow-[2px_2px_0px_#000] transition-all ${
                    camActive ? 'block' : 'hidden'
                  } ${miniPip ? 'h-12 w-10 opacity-30' : 'h-24 w-20 opacity-95'}`}
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="h-full w-full -scale-x-100 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setMiniPip((v) => !v)}
                    aria-label={miniPip ? 'Show self cam PiP' : 'Minimize self cam PiP'}
                    className="absolute top-0.5 right-0.5 cursor-pointer rounded bg-black/70 p-0.5 text-white"
                  >
                    {miniPip ? (
                      <Eye className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-2.5 w-2.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Tracking & Mic Indicator */}
                {camActive ? (
                  <div className="absolute top-4 left-4 flex items-center gap-1.5">
                    <span
                      className={`rounded-lg border-2 border-black px-2 py-0.5 text-[10px] font-black uppercase ${
                        faceDetected
                          ? 'bg-emerald-400 text-black'
                          : 'bg-amber-300 text-black'
                      }`}
                    >
                      {faceDetected
                        ? `FACE • MOUTH ${liveViseme}`
                        : `MIC FALLBACK • ${liveViseme}`}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg border-2 border-black bg-zinc-900 px-2 py-0.5 text-[10px] font-black text-white">
                      <Mic className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                      <span
                        className="inline-block h-2 rounded bg-emerald-400 transition-all"
                        style={{ width: `${Math.max(4, Math.round(micLevel * 28))}px` }}
                      />
                    </span>
                  </div>
                ) : null}

                {/* Recording Timer */}
                {isRecording ? (
                  <div className="absolute top-4 right-4 flex items-center gap-1.5 rounded-lg border-2 border-black bg-red-600 px-2.5 py-0.5 text-xs font-black text-white">
                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
                    REC {formatTimer(elapsedMs)}
                  </div>
                ) : null}

                {/* Countdown Overlay */}
                {countdownSec !== null ? (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/50">
                    <span className="rounded-3xl border-4 border-black bg-amber-300 px-8 py-4 text-6xl font-black text-black shadow-[6px_6px_0px_#000]">
                      {countdownSec}
                    </span>
                    <p className="mt-2 rounded-lg border border-black bg-zinc-900 px-3 py-1 text-xs font-black uppercase text-white">
                      Get Ready — Take #{takeNumber}
                    </p>
                  </div>
                ) : null}

                {/* Start Cam Overlay */}
                {!camActive ? (
                  <div className="absolute inset-x-4 bottom-4 flex flex-col items-center gap-2 rounded-2xl border-3 border-black bg-zinc-950/90 p-3 text-center">
                    <p className="text-xs font-black uppercase text-amber-300">
                      Face &amp; Mic Stay Local Until You Finish a Take
                    </p>
                    <button
                      type="button"
                      disabled={camLoading}
                      onClick={() => void startCamAndMic()}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-black bg-emerald-400 px-5 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-emerald-300 disabled:opacity-60"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      {camLoading
                        ? 'Loading Face Tracker...'
                        : 'Start Cam & Mic'}
                    </button>
                  </div>
                ) : null}
              </div>

              {camError ? (
                <p className="rounded-xl border-2 border-red-800 bg-red-100 px-3 py-2 text-xs font-black text-red-900">
                  {camError}
                </p>
              ) : null}

              {/* Record / Stop Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {isRecording ? (
                  <button
                    type="button"
                    onClick={() =>
                      session ? void broadcastStopTake() : stopLocalRecording()
                    }
                    className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border-3 border-black bg-zinc-900 px-4 text-xs font-black uppercase text-red-400 shadow-[4px_4px_0px_#000] hover:bg-zinc-800"
                  >
                    <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                    {session ? 'Stop All Phones' : 'Stop Recording'}
                  </button>
                ) : session ? (
                  <>
                    <button
                      type="button"
                      disabled={!camActive || countdownSec !== null || uploading}
                      onClick={handleSyncedRecordClick}
                      className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border-3 border-black bg-red-600 px-4 text-xs font-black uppercase text-white shadow-[4px_4px_0px_#000] hover:bg-red-500 disabled:opacity-50"
                    >
                      <Radio className="h-4 w-4" aria-hidden="true" />
                      Synced Record Take #{takeNumber} (3s)
                    </button>
                    <button
                      type="button"
                      disabled={!camActive || countdownSec !== null || uploading}
                      onClick={handleSoloRecordClick}
                      className="inline-flex min-h-12 cursor-pointer items-center gap-1.5 rounded-2xl border-3 border-black bg-amber-300 px-3.5 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-amber-200 disabled:opacity-50"
                    >
                      <Video className="h-4 w-4" aria-hidden="true" />
                      Solo
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!camActive || uploading}
                    onClick={handleSoloRecordClick}
                    className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border-3 border-black bg-red-600 px-4 text-xs font-black uppercase text-white shadow-[4px_4px_0px_#000] hover:bg-red-500 disabled:opacity-50"
                  >
                    <Video className="h-4 w-4" aria-hidden="true" />
                    Record Clip (Auto-Saves)
                  </button>
                )}
              </div>

              {/* Upload Status & Error */}
              {uploadStatus ? (
                <div className="flex items-center gap-2 rounded-xl border-2 border-black bg-emerald-200 px-3 py-2 text-xs font-black text-emerald-950">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{uploadStatus}</span>
                </div>
              ) : null}

              {uploadError ? (
                <div className="rounded-xl border-2 border-red-800 bg-red-100 px-3 py-2 text-xs font-black text-red-900">
                  {uploadError}
                </div>
              ) : null}

              {/* Inline Recorded Clip Playback + Save / Upload */}
              {lastTake ? (
                <div className="space-y-2 rounded-2xl border-3 border-black bg-white p-3 shadow-[4px_4px_0px_#000]">
                  <p className="text-[11px] font-black uppercase text-zinc-700">
                    Recorded Clip Preview (Take #{lastTake.motionTrack.takeNumber} •{' '}
                    {(lastTake.motionTrack.durationMs / 1000).toFixed(1)}s)
                  </p>
                  {lastTake.previewUrl ? (
                    <video
                      controls
                      playsInline
                      src={lastTake.previewUrl}
                      className="max-h-56 w-full rounded-xl border-2 border-black bg-black object-contain"
                    />
                  ) : (
                    <p className="text-xs font-bold text-red-700">
                      Video stream produced 0 bytes — try holding record for at least 1 second.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!lastTake.videoBlob}
                      onClick={() => void handleSaveClipToPhone()}
                      className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-black bg-amber-300 px-3 text-xs font-black uppercase hover:bg-amber-200 disabled:opacity-50"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Save 9:16 Clip to Phone
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMotion}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-sky-200 px-3 text-xs font-black uppercase hover:bg-sky-300"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Motion JSON
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => void uploadTakeArtifact(lastTake)}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-emerald-400 px-3 text-xs font-black uppercase hover:bg-emerald-300 disabled:opacity-50"
                    >
                      <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                      {uploading ? 'Uploading...' : 'Upload to Vault'}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Right Column: Live Mood Buttons, Backdrops & Recording Settings */}
            <div className="space-y-3 md:col-span-6">
              {/* Expression / Mood Taps */}
              <div className="rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                <p className="mb-1.5 text-[11px] font-black uppercase text-zinc-700">
                  Live Expression Swaps (Recorded in Motion JSON)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {rig.moods.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMoodId(m.id)}
                      aria-pressed={moodId === m.id}
                      className={`min-h-10 cursor-pointer rounded-xl border-2 border-black px-2 text-xs font-black uppercase ${
                        moodId === m.id
                          ? 'bg-amber-300 text-black shadow-[2px_2px_0px_#000]'
                          : 'bg-zinc-100 text-zinc-800 hover:bg-amber-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Shop & Lift Backdrops */}
              <div className="rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-black uppercase text-zinc-700">
                    Your Shop Backdrop
                  </p>
                  {session ? (
                    <button
                      type="button"
                      onClick={() => void broadcastBackdrop(backdropId)}
                      className="cursor-pointer rounded-lg border border-black bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase text-black hover:bg-amber-200"
                    >
                      Sync to All Phones
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {STUDIO_BACKDROPS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => setBackdropId(bg.id)}
                      aria-pressed={backdropId === bg.id}
                      className={`cursor-pointer rounded-xl border-2 border-black px-2.5 py-2 text-left ${
                        backdropId === bg.id
                          ? 'bg-emerald-300 text-black shadow-[2px_2px_0px_#000]'
                          : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                      }`}
                    >
                      <span className="block text-[11px] font-black uppercase">
                        {bg.label}
                      </span>
                      <span className="block text-[9px] font-bold text-zinc-700">
                        {bg.subtitle}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Recording Options */}
              <div className="space-y-2 rounded-2xl border-3 border-black bg-white p-3.5 shadow-[4px_4px_0px_#000]">
                <p className="text-[11px] font-black uppercase text-zinc-700">
                  Take &amp; Audio Options
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 rounded-xl border-2 border-black bg-amber-50 px-2.5 py-1.5 text-xs font-black uppercase">
                    Take #
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={takeNumber}
                      onChange={(e) =>
                        setTakeNumber(Math.max(1, Number(e.target.value) || 1))
                      }
                      className="w-14 rounded border border-black bg-white px-1.5 py-0.5 text-center text-xs font-black"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setAutoUpload((v) => !v)}
                    aria-pressed={autoUpload}
                    className={`cursor-pointer rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black uppercase ${
                      autoUpload
                        ? 'bg-emerald-300 text-black'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    Auto-Upload: {autoUpload ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowWatermark((v) => !v)}
                    aria-pressed={showWatermark}
                    className={`cursor-pointer rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black uppercase ${
                      showWatermark
                        ? 'bg-amber-300 text-black'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    Watermark: {showWatermark ? 'ON' : 'OFF'}
                  </button>

                  {session ? (
                    <button
                      type="button"
                      onClick={() => setHostSlateBeep((v) => !v)}
                      aria-pressed={hostSlateBeep}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black uppercase ${
                        hostSlateBeep
                          ? 'bg-sky-200 text-black'
                          : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      {hostSlateBeep ? (
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Slate Beep
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={camActive}
                    onClick={() => setRawVoiceMic((v) => !v)}
                    aria-pressed={rawVoiceMic}
                    className={`cursor-pointer rounded-xl border-2 border-black px-3 py-1.5 text-xs font-black uppercase disabled:opacity-50 ${
                      rawVoiceMic
                        ? 'bg-amber-200 text-black'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    Raw Studio Mic: {rawVoiceMic ? 'ON' : 'DSP'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
