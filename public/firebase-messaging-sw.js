/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/12.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.0.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyBgpthsyKagLYEt2pOM5qXcBUGUxl7vYDY',
  authDomain: 'docintelli.firebaseapp.com',
  projectId: 'docintelli',
  storageBucket: 'docintelli.firebasestorage.app',
  messagingSenderId: '51612982617',
  appId: '1:51612982617:web:e449f22378bdc87e5a0048',
  measurementId: 'G-5H9GQ782FW',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || 'DocIntelli Alert';
  const options = {
    body: payload.notification?.body || 'Document processing status updated.',
  };
  self.registration.showNotification(title, options);
});
