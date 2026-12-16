import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import AdminChallengesScreen from '../../features/admin/screens/AdminChallengesScreen';

export default function AdminChallengesRoute() {
  return (
    <AdminProtectedRoute>
      <AdminChallengesScreen />
    </AdminProtectedRoute>
  );
}
