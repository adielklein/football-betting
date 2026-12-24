// שורת הטעינה (index.html): הקבצים ירדו והאפליקציה מתחילה לרוץ
window.__boot?.step(40);
import React from 'react';
import ReactDOM from 'react-dom/client';
import './services/colorScheme';
import './services/attachUserHeader';
import { installGlobalErrorReporting } from './services/errorReport';
import './index.css';
import App from './App';
import { resumeHash, storedUserId } from './services/resumeState';

// iOS סגר את האפליקציה ברקע והיא נפתחת שוב מכתובת ההתחלה. אם יצאנו ממנה
// לפני זמן קצר - חוזרים למסך שהיינו בו (services/resumeState.js)
try {
  const back = resumeHash(storedUserId(), window.location.hash);
  if (back) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + back);
} catch (e) { /* פתיחה רגילה */ }
import reportWebVitals from './reportWebVitals';

installGlobalErrorReporting();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

reportWebVitals();

// ========================================
// 🔔 רישום Service Worker להתראות Push
// ========================================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/service-worker.js')
      .then(registration => {
        console.log('✅ Service Worker registered successfully!');
        console.log('📍 Scope:', registration.scope);

        // בדוק עדכונים כל 5 דקות
        setInterval(() => {
          registration.update().then(() => {
            console.log('🔄 Service Worker checked for updates');
          }).catch(err => {
            // אל תדפיס שגיאות של update - זה לא קריטי
            console.debug('Update check:', err.message);
          });
        }, 5 * 60 * 1000);

        // האזן לעדכונים
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (newWorker) {
            console.log('🆕 New Service Worker found!');
            
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                console.log('✨ New Service Worker installed, refresh to update');
              }
            });
          }
        });
      })
      .catch(error => {
        console.error('❌ Service Worker registration failed:', error);
      });
  });
} else {
  console.warn('⚠️ Service Workers are not supported in this browser');
}