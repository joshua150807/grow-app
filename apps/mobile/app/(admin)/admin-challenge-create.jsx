import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import ChallengeCreateScreen from '../../features/community/screens/ChallengeCreateScreen';

/** C4: the challenge create screen in admin mode (Grow challenge, fixed Grow Points). */
export default function AdminChallengeCreateRoute() {
  return (
    <AdminProtectedRoute>
      <ChallengeCreateScreen admin />
    </AdminProtectedRoute>
  );
}
