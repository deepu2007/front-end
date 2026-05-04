# Previu Frontend

React frontend for the Previu Patient Management Platform.
Connects to the backend at `previu.up.railway.app`.

## Quick Start

```bash
npm install
cp .env.example .env          # Already set to Railway backend
npm start                     # http://localhost:3000
```

## Build for Production

```bash
npm run build                 # Output: /build
```

## Deploy to Vercel / Netlify

```bash
# Vercel (one command)
npx vercel --prod

# Netlify
npx netlify deploy --prod --dir=build
```

## Environment Variables

| Variable             | Default                              | Description           |
|----------------------|--------------------------------------|-----------------------|
| REACT_APP_API_URL    | https://previu.up.railway.app/api    | Backend API base URL  |

## Pages

| Route                     | Page                    |
|---------------------------|-------------------------|
| /login                    | Navigator Login         |
| /dashboard                | Dashboard               |
| /patients                 | Patient List            |
| /patients/new             | Add Patient             |
| /patients/:id             | Patient Detail (tabs)   |
| /patients/:id/edit        | Edit Patient            |
| /patients/:id/addresses   | Address Management      |
| /appointments             | All Appointments        |
| /appointments/new         | Book Appointment        |

## API Integration

All API calls are in `src/services/api.js`.
JWT token is stored in `localStorage` as `previu_token`.
Auto-logout on 401 responses.
