import { Component, Suspense, type ReactNode } from 'react';
import { PageErrorState, PageSpinner } from '@/components/PageState';

interface PageBoundaryProps {
  children: ReactNode;
  className?: string;
}

/** Shows a spinner while a page loads and a message when it crashes or its file is gone after a deployment. */
export default class PageBoundary extends Component<PageBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { children, className } = this.props;

    if (this.state.failed) {
      return (
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
          <PageErrorState
            title="This page could not be shown"
            message="Reload to try again with the latest version."
            onRetry={() => window.location.reload()}
          />
        </div>
      );
    }

    return (
      <Suspense fallback={<PageSpinner className={className} label="Loading page" />}>
        {children}
      </Suspense>
    );
  }
}
