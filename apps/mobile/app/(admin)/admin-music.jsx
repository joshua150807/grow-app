import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import AdminMusicScreen from '../../features/admin/screens/AdminMusicScreen';

export default function AdminMusicRoute() {
  return (
    <AdminProtectedRoute>
      <AdminMusicScreen />
    </AdminProtectedRoute>
  );
}
