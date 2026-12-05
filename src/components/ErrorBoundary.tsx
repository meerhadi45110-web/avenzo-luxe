import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BrandMark } from './BrandMark';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Prevent crashing the shell; user can recover cleanly via actions below.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#101010] text-white flex flex-col items-center justify-center p-8 text-center space-y-6">
          <BrandMark inverted />
          <div className="space-y-2 max-w-md">
            <p className="text-xs uppercase tracking-[0.25em] text-[#D6AD55]">Error 500 · Service Recovery</p>
            <h1 className="font-display text-3xl font-semibold">Temporary Atelier Interruption</h1>
            <p className="text-xs text-white/70 leading-relaxed">
              We encountered an unexpected display interruption. Your saved bag, account, and orders remain protected.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                window.history.pushState({}, '', '/');
                this.setState({ hasError: false });
              }}
              className="px-6 py-3 bg-[#D6AD55] text-[#101010] text-xs font-semibold uppercase tracking-wider hover:bg-[#C29940]"
            >
              Return to Home
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-3 border border-white/25 text-white text-xs font-medium uppercase tracking-wider hover:bg-white/10"
            >
              Reload Storefront
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
