importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyCE5CC0tBaXq9UH6VkG0fc8J66EtXmtFrY',
  authDomain: 'bakkal-30cfb.firebaseapp.com',
  databaseURL: 'https://bakkal-30cfb-default-rtdb.firebaseio.com',
  projectId: 'bakkal-30cfb',
  storageBucket: 'bakkal-30cfb.firebasestorage.app',
  messagingSenderId: '584879168837',
  appId: '1:584879168837:web:e21e873938027c752fb22c',
  measurementId: 'G-7HHBHKJWTQ',
});

firebase.messaging();
