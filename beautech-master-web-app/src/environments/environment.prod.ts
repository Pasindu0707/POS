export const environment = {
    production: true,
    // Production build talks to the backend directly (no dev proxy). The backend
    // must allow this origin via CORS, or be served behind the same origin.
    // ⚠️ Replace with your deployed backend URL (no trailing slash), e.g.
    //    'https://pos-backend.onrender.com'  — API_BASE appends '/api/v1'.
    apiUrl: 'https://REPLACE-WITH-YOUR-BACKEND.onrender.com'
};
