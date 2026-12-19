import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { Spinner } from './primitives';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the error local to the view; the shell remains usable.
    console.error('View render failed', error, info.componentStack);
  }

  reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback(this.state.error, this.reset);
      return (
        <section className="ui-empty-state" role="alert">
          <h2>This view ran into a problem.</h2>
          <p>{this.state.error.message || 'Something went wrong.'}</p>
          <button type="button" className="ui-button ui-button-secondary" onClick={this.reset}>
            Try again
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}

export function RouteFallback() {
  return (
    <div className="route-loading" style={{ padding: '24px' }}>
      <Spinner label="Opening…" />
    </div>
  );
}

export function ViewBoundary({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<RouteFallback />}>{children}</Suspense>
    </ErrorBoundary>
  );
}
