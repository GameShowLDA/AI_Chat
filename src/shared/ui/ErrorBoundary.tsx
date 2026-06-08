import { Alert, Button } from 'antd';
import React from 'react';

interface State {
  error?: Error;
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="center-screen">
          <Alert
            type="error"
            showIcon
            title="Ошибка приложения"
            description={this.state.error.message}
            action={<Button onClick={() => window.location.reload()}>Повторить</Button>}
          />
        </div>
      );
    }
    return this.props.children;
  }
}
