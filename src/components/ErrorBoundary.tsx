import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFF6DE] text-[#1D1B16] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-[24px] bg-white border-2 border-[#1D1B16] shadow-[4px_4px_0_#1D1B16] p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#C7402D]">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h1 className="font-display text-xl font-bold">Something went wrong</h1>
            </div>
            <p className="text-sm text-[#4B2E1A] break-words">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="min-h-[42px] px-5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" /> Reload Store
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
