import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import AdminCreatorScreen from '../../features/admin/screens/AdminCreatorScreen';

export default function AdminCreatorsRoute() {
  return (
    <AdminProtectedRoute>
      <AdminCreatorScreen />
    </AdminProtectedRoute>
  );
}
