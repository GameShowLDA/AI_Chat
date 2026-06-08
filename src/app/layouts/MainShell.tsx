import { Layout } from 'antd';
import { motion } from 'framer-motion';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '../../widgets/sidebar/Sidebar';

export function MainShell(): React.ReactElement {
  return (
    <Layout className="app-shell">
      <Sidebar />
      <Layout.Content className="content-shell">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="page-frame"
        >
          <Outlet />
        </motion.div>
      </Layout.Content>
    </Layout>
  );
}
