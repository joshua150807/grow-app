import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import AdminSocialModerationScreen from '../../features/admin/screens/AdminSocialModerationScreen';

export default function AdminSocialModerationRoute() {
  return (
    <AdminProtectedRoute>
      <AdminSocialModerationScreen />
    </AdminProtectedRoute>
  );
}
