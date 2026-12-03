import { Redirect } from 'expo-router';

import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import AdminReportsScreen from '../../features/admin/screens/AdminReportsScreen';
import { isCommunityEnabled } from '../../features/community/communityFlags';

export default function AdminReportsRoute() {
  if (!isCommunityEnabled()) {
    return <Redirect href="/" />;
  }

  return (
    <AdminProtectedRoute>
      <AdminReportsScreen />
    </AdminProtectedRoute>
  );
}
