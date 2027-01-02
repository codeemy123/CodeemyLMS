import AdminCollection from '@/features/management/components/admin-collection';
import AssessmentAccessReviews from '@/features/database/assessment-access';
import QuizBuilder from '@/features/database/quiz-builder';
export default function Page() {
  return (
    <>
      <AssessmentAccessReviews />
      <QuizBuilder />
      <details style={{ marginTop: 20 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, padding: '8px 0' }}>
          Manage Raw Assessment Records
        </summary>
        <AdminCollection entity="assessments" />
      </details>
    </>
  );
}
