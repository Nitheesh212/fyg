import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Prevents unexpected runtime or chunk-load failures from leaving visitors on a blank black screen.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[FYG ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen flex-col items-center justify-center bg-[#080809] px-6 text-center text-[#eae8e3]">
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
            Something interrupted this view
          </p>
          <h1 className="mt-3 font-serif text-[36px] leading-tight">
            Let’s reload the archive.
          </h1>
          <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-[#8e8d8a]">
            A fresh copy usually clears stale cached files right away.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-7 rounded-full bg-[#eae8e3] px-6 py-2.5 text-[12.5px] font-medium text-[#080809] transition-colors hover:bg-white"
          >
            Reload page
          </button>
        </main>
      );
    }

    return this.props.children;
  }
}
