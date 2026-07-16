import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { logBuildInfo } from './buildInfo';
import { startVersionCheck } from './utils/versionCheck';

logBuildInfo();
startVersionCheck();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<React.StrictMode><App /></React.StrictMode>);
