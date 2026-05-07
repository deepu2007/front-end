# Frontend — React JS

## Project Overview
- **Type**: Frontend web application
- **Framework**: React JS
- **Language**: JavaScript / TypeScript *(update)*
- **API**: Communicates with Spring Boot backend via REST
- **Base API URL**: `http://localhost:8080/api/v1` *(update for each env)*

## Tech Stack
| Layer | Technology |
|---|---|
| Framework | React JS |
| Language | JavaScript / TypeScript *(update)* |
| State Management | *(Redux / Zustand / Context API — update)* |
| API Calls | *(Axios / Fetch / React Query — update)* |
| Routing | React Router |
| Styling | *(Tailwind / CSS Modules / MUI — update)* |
| Testing | Jest, React Testing Library |
| Package Manager | npm / yarn *(update)* |

## Project Structure
```
src/
├── components/        # Reusable UI components
│   ├── common/        # Truly generic (Button, Input, Modal)
│   └── features/      # Feature-specific components
├── pages/             # Page-level components (route targets)
├── hooks/             # Custom React hooks
├── services/          # API call functions (axios/fetch wrappers)
├── store/             # State management (Redux/Zustand/Context)
├── utils/             # Helper functions
├── constants/         # App-wide constants
├── types/             # TypeScript types/interfaces (if using TS)
└── assets/            # Images, fonts, static files
```
*Update structure to match your actual layout*

## API Communication
- All API calls go through `src/services/`
- Base URL configured via environment variable:
```javascript
// .env
REACT_APP_API_BASE_URL=http://localhost:8080/api/v1
```
- *(Update with actual Axios instance / React Query setup if applicable)*

Example service pattern:
```javascript
// src/services/userService.js
import axios from './axiosInstance';

export const getUser = (id) => axios.get(`/users/${id}`);
export const createUser = (data) => axios.post('/users', data);
```

## Environment Variables
```bash
# .env.local (never commit)
REACT_APP_API_BASE_URL=http://localhost:8080/api/v1

# .env.example (commit this)
REACT_APP_API_BASE_URL=your_backend_url_here
```
- All env vars must be prefixed with `REACT_APP_` to be accessible in React
- Never put secrets in frontend env vars — they are visible in the browser

## Coding Conventions
- **Components**: Functional components only (no class components)
- **Naming**: PascalCase for components, camelCase for functions/variables
- **Files**: One component per file, filename matches component name
- **Props**: Destructure props in function signature
- **Hooks**: Custom hooks prefixed with `use` (e.g., `useAuth`, `useFetch`)
- **State**: Keep state as local as possible, lift only when needed
- **Side effects**: All API calls inside `useEffect` or custom hooks

## Running Locally
```bash
# Install dependencies
npm install

# Start dev server
npm start

# Build for production
npm run build

# Run tests
npm test
```

## Testing
- Unit tests for utility functions and hooks
- Component tests using React Testing Library
- Test user behavior, not implementation details
- Mock API calls in tests — never hit real backend

## Backend Integration Notes
- Backend runs on `http://localhost:8080`
- CORS is configured on the Spring Boot side
- Auth token *(JWT etc.)* stored in *(localStorage / httpOnly cookie — update)*
- Token sent as `Authorization: Bearer <token>` header *(update if different)*

## Key Decisions Log
@decisions.md

## Rules for Claude
- Always use functional components and hooks
- Never put API base URLs or secrets hardcoded in source files
- All API calls go through `src/services/` — never call fetch/axios directly in components
- Keep components focused — if a component is doing too much, split it
- Use environment variables for anything that changes between environments
- Match the existing folder structure when adding new features
- Write tests for new components and hooks
- Handle loading and error states for every API call

## Open Questions / TODOs
- *(Add as decisions are made in chats)*
