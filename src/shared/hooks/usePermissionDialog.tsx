/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useMemo } from 'react';
import { Modal, Checkbox, Typography } from 'antd';
import { usePermissionStore } from '../../store/permissionStore';
import type { PermissionRequest } from '../../types/domain';
import type { PropsWithChildren, ReactElement } from 'react';
import { permissionScope } from '../lib/permissions';

interface PermissionDialogContextValue {
  requestPermission: (request: PermissionRequest) => Promise<boolean>;
}

const PermissionDialogContext = createContext<PermissionDialogContextValue | null>(null);

export function PermissionDialogProvider({ children }: PropsWithChildren): ReactElement {
  const hasPermission = usePermissionStore((state) => state.hasPermission);
  const grant = usePermissionStore((state) => state.grant);

  const value = useMemo<PermissionDialogContextValue>(
    () => ({
      requestPermission: (request) =>
        new Promise<boolean>((resolve) => {
          const key = permissionScope(request.kind, request.rememberKey);
          if (hasPermission(request.workspaceRoot, key)) {
            resolve(true);
            return;
          }

          let remember = true;
          Modal.confirm({
            title: request.title,
            icon: null,
            okText: 'Да',
            cancelText: 'Нет',
            centered: true,
            content: (
              <div className="permission-copy">
                <Typography.Paragraph>{request.detail}</Typography.Paragraph>
                <Checkbox defaultChecked onChange={(event) => {
                  remember = event.target.checked;
                }}>
                  Да и запомнить
                </Checkbox>
              </div>
            ),
            onOk() {
              if (remember) grant(request.workspaceRoot, key);
              resolve(true);
            },
            onCancel() {
              resolve(false);
            }
          });
        })
    }),
    [grant, hasPermission]
  );

  return <PermissionDialogContext.Provider value={value}>{children}</PermissionDialogContext.Provider>;
}

export function usePermissionDialog(): PermissionDialogContextValue {
  const context = useContext(PermissionDialogContext);
  if (!context) {
    throw new Error('PermissionDialogProvider is missing');
  }
  return context;
}
