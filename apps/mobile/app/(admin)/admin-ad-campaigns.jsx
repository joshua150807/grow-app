import AdminProtectedRoute from '../../features/admin/components/AdminProtectedRoute';
import AdminAdCampaignsScreen from '../../features/admin/screens/AdminAdCampaignsScreen';

export default function AdminAdCampaignsRoute() {
  return (
    <AdminProtectedRoute>
      <AdminAdCampaignsScreen />
    </AdminProtectedRoute>
  );
}
