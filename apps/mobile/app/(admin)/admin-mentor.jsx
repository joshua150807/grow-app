import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import AdminMentorScreen from '../../features/admin/screens/AdminMentorScreen';

export default function AdminMentorRoute() {
  return (
    <AdminProtectedRoute>
      <AdminMentorScreen />
    </AdminProtectedRoute>
  );
}
