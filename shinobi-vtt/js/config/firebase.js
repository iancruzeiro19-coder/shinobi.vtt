import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
    getFirestore,
    runTransaction,
    doc,
    setDoc,
    getDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    collection
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

export const appId = typeof __app_id !== 'undefined' ? __app_id : 'shinobi-vtt-default';

const MEU_FIREBASE_CONFIG = {
    apiKey: "AIzaSyDymIXAssx15J8huSrs50X3KpPJ9Oh_59M",
    authDomain: "mesa-naruto-rpg.firebaseapp.com",
    projectId: "mesa-naruto-rpg",
    storageBucket: "mesa-naruto-rpg.firebasestorage.app",
    messagingSenderId: "612962343516",
    appId: "1:612962343516:web:7f45561b92c36f62c52499"
};

let parsedFirebaseConfig = MEU_FIREBASE_CONFIG;
try {
    if (typeof __firebase_config !== 'undefined' && __firebase_config) {
        parsedFirebaseConfig = JSON.parse(__firebase_config);
    }
} catch (e) {}

export let fbApp = null;
export let fbAuth = null;
export let fbDb = null;
export let useCloudSync = false;

export const isCloudReady = () => Boolean(useCloudSync && fbDb && fbAuth?.currentUser);

export const roomDocRef = (roomCode) =>
    doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_rooms', roomCode);

export async function initCloudConnection({ onStatus, onAuthenticated } = {}) {
    if (!parsedFirebaseConfig || !parsedFirebaseConfig.apiKey || parsedFirebaseConfig.apiKey === 'COLE_AQUI') {
        onStatus?.('unconfigured');
        return false;
    }

    try {
        fbApp = initializeApp(parsedFirebaseConfig);
        fbAuth = getAuth(fbApp);
        fbDb = getFirestore(fbApp);

        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
            await signInWithCustomToken(fbAuth, __initial_auth_token);
        } else {
            await signInAnonymously(fbAuth);
        }

        if (fbAuth.currentUser) {
            useCloudSync = true;
            onAuthenticated?.(fbAuth.currentUser.uid);
            onStatus?.('connected');
            return true;
        }
    } catch (err) {
        console.warn("Falha ao conectar na nuvem, usando modo local:", err);
        onStatus?.('error', err);
    }
    return false;
}

export {
    runTransaction,
    doc,
    setDoc,
    getDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    collection
};