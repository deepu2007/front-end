import api from './api';

// AI-suggested report review (backend: ReportReviewController).
// A doctor and a navigator each review a report independently; the server
// scopes the queue to the caller's own patients and drops a report from a
// reviewer's queue once that reviewer has submitted.
export const reportReviewAPI = {
  // GET /api/report-reviews/pending -> [PendingItem]
  pending: () => api.get('/report-reviews/pending'),

  // POST /api/report-reviews/{triageResultId}
  // Body: { outcome: 'AGREED' | 'ADJUSTED', note?, acceptedActionIds: [] }
  // ADJUSTED requires a note. Accepted actions become care-plan items.
  submit: (triageResultId, body) => api.post(`/report-reviews/${triageResultId}`, body),
};
