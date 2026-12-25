'use client';

import { Component, type ReactNode } from 'react';
import { trackShopEvent } from '@/lib/analytics';

export interface ModelErrorBoundaryProps {
  modelId: string;
  modelKind: 'character' | 'bike' | 'environment' | 'tool' | 'prop';
  fallback: ReactNode;
  children: ReactNode;
  onFallback?: (error: Error) => void;
}

interface ModelErrorBoundaryState {
  hasError: boolean;
}

export class ModelErrorBoundary extends Component<
  ModelErrorBoundaryProps,
  ModelErrorBoundaryState
> {
  private reported = false;

  constructor(props: ModelErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ModelErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error): void {
    if (!this.reported) {
      this.reported = true;
      trackShopEvent('stunt_model_fallback', {
        modelId: this.props.modelId,
        modelKind: this.props.modelKind,
        message: (error?.message || 'Model load failure').slice(0, 140),
      });
    }
    this.props.onFallback?.(error);
  }

  override componentDidUpdate(prevProps: ModelErrorBoundaryProps): void {
    if (prevProps.modelId !== this.props.modelId && this.state.hasError) {
      this.reported = false;
      this.setState({ hasError: false });
    }
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}
