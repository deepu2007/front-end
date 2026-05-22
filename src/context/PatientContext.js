// src/context/PatientContext.js
// Mirrors AuthContext pattern but for patient sessions.
// Reads previu_patient + previu_token from localStorage (set by PatientLoginPage / WelcomePage).

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const PatientContext = createContext(null);

export function PatientProvider({ children }) {
  const navigate = useNavigate();
  const [patient, setPatient] = useState(() => {
    try {
      const raw = localStorage.getItem('previu_patient');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });

  // Keep in sync if another tab logs in/out
  useEffect(() => {
    function onStorage(e) {
      if (e.key === 'previu_patient') {
        try {
          setPatient(e.newValue ? JSON.parse(e.newValue) : null);
        } catch { setPatient(null); }
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function logout() {
    localStorage.removeItem('previu_token');
    localStorage.removeItem('previu_patient');
    setPatient(null);
    navigate('/login');
  }

  return (
    <PatientContext.Provider value={{ patient, logout }}>
      {children}
    </PatientContext.Provider>
  );
}

export function usePatient() {
  return useContext(PatientContext);
}
