import * as fb from './config.js';

// --- ROUTER: ПРОВЕРКА АВТОРИЗАЦИИ ---
fb.onAuthStateChanged(fb.auth, (user) => {
    const path = window.location.pathname;
    const isAuthPage = path.includes('chats') || path.includes('settings');
    const isIndex = path.includes('index') || path === '/';

    if (!user && isAuthPage) {
        window.location.href = 'index.html';
    } else if (user && isIndex) {
        window.location.href = 'chats.html';
    }

    // Если мы в настройках, подгружаем текущие данные в инпуты
    if (user && path.includes('settings')) {
        loadSettings(user.uid);
    }
});

// --- ШИФРОВАНИЕ XOR ---
const SALT = 42; 
const encrypt = (text) => btoa(text.split('').map(c => String.fromCharCode(c.charCodeAt(0) ^ SALT)).join(''));
const decrypt = (encoded) => atob(encoded).split('').map(c => String.fromCharCode(c.charCodeAt(0) ^ SALT)).join('');

// --- АВТОРИЗАЦИЯ (ВХОД) ---
window.login = async () => {
    const dName = document.getElementById('dName')?.value;
    const uName = document.getElementById('uName')?.value.replace('@', '').toLowerCase();
    const bDate = document.getElementById('bDate')?.value;

    if (!dName || !uName) return alert("Бро, введи имя и юзернейм!");

    try {
        const res = await fb.signInWithPopup(fb.auth, fb.provider);
        // Сохраняем первичные данные
        await fb.setDoc(fb.doc(fb.db, "users", res.user.uid), {
            uid: res.user.uid,
            displayName: dName,
            username: uName,
            birthDate: bDate || "",
            hideBirth: false,
            hideUser: false
        }, { merge: true });
        window.location.href = 'chats.html';
    } catch (e) { alert(e.message); }
};

// --- ПОИСК ЮЗЕРОВ ---
window.searchUser = async () => {
    const val = document.getElementById('searchInput').value.replace('@', '').toLowerCase();
    if (val.length < 2) return;

    const q = fb.query(fb.collection(fb.db, "users"), fb.where("username", "==", val));
    const snap = await fb.getDocs(q);
    
    const list = document.getElementById('contactsList');
    list.innerHTML = '';
    
    snap.forEach(doc => {
        const u = doc.data();
        const letter = u.displayName.charAt(0).toUpperCase();
        
        list.innerHTML += `
            <div class="chat-list-item" onclick="startChat('${u.uid}', '${u.displayName}', '${u.username}')" style="padding: 15px 20px; display: flex; align-items: center; gap: 15px; cursor: pointer;">
                <div class="avatar-circle" style="width:40px; height:40px; font-size:14px;">${letter}</div>
                <div>
                    <div style="font-weight:bold;">${u.displayName}</div>
                    <div style="font-size:12px; color:var(--text-dim);">@${u.username}</div>
                </div>
            </div>`;
    });
};

// --- ЧАТ: ВЫБОР И ЗАГРУЗКА ---
let activeChatId = null;

window.startChat = (uid, name, uname) => {
    activeChatId = uid;
    const letter = name.charAt(0).toUpperCase();
    
    // Обновляем шапку
    document.getElementById('chatHeaderName').innerText = name;
    document.getElementById('chatHeaderStatus').innerText = '@' + uname;
    document.getElementById('chatHeaderAva').innerText = letter;
    
    document.body.classList.add('active-chat');
    loadMessages(uid);
};

window.sendMessage = async () => {
    const inp = document.getElementById('msgInput');
    if (!inp.value || !activeChatId) return;

    const msg = encrypt(inp.value);
    const chatId = [fb.auth.currentUser.uid, activeChatId].sort().join('_');

    await fb.addDoc(fb.collection(fb.db, "chats", chatId, "messages"), {
        sender: fb.auth.currentUser.uid,
        text: msg,
        time: fb.serverTimestamp()
    });
    inp.value = '';
};

function loadMessages(targetUid) {
    const chatId = [fb.auth.currentUser.uid, targetUid].sort().join('_');
    const q = fb.query(fb.collection(fb.db, "chats", chatId, "messages"), fb.orderBy("time", "asc"));

    fb.onSnapshot(q, (snap) => {
        const box = document.getElementById('chatBox');
        box.innerHTML = '';
        snap.forEach(doc => {
            const m = doc.data();
            const isMe = m.sender === fb.auth.currentUser.uid;
            box.innerHTML += `<div class="bubble ${isMe ? 'out' : 'in'}">${decrypt(m.text)}</div>`;
        });
        box.scrollTop = box.scrollHeight;
    });
}

// --- ПРОФИЛЬ ---
window.openProfile = async () => {
    if (!activeChatId) return;
    const snap = await fb.getDoc(fb.doc(fb.db, "users", activeChatId));
    if (!snap.exists()) return;
    
    const u = snap.data();
    const letter = u.displayName.charAt(0).toUpperCase();

    document.getElementById('profName').innerText = u.displayName;
    document.getElementById('profAvaCircle').innerText = letter;
    
    // Логика приватности
    document.getElementById('profUser').innerText = u.hideUser ? "Скрыто" : "@" + u.username;
    document.getElementById('profBirth').innerText = u.hideBirth ? "Скрыто" : (u.birthDate || "Не указана");
    
    document.getElementById('profileModal').style.display = 'block';
    document.getElementById('overlay').style.display = 'block';
};

window.closeProfile = () => {
    document.getElementById('profileModal').style.display = 'none';
    document.getElementById('overlay').style.display = 'none';
};

// --- НАСТРОЙКИ ---
async function loadSettings(uid) {
    const snap = await fb.getDoc(fb.doc(fb.db, "users", uid));
    if (snap.exists()) {
        const u = snap.data();
        if (document.getElementById('setDName')) document.getElementById('setDName').value = u.displayName || "";
        if (document.getElementById('setUName')) document.getElementById('setUName').value = u.username || "";
        if (document.getElementById('setHideBirth')) document.getElementById('setHideBirth').checked = u.hideBirth || false;
        if (document.getElementById('setHideUser')) document.getElementById('setHideUser').checked = u.hideUser || false;
    }
}

window.saveSettings = async () => {
    const user = fb.auth.currentUser;
    if (!user) return;
    
    try {
        await fb.setDoc(fb.doc(fb.db, "users", user.uid), {
            displayName: document.getElementById('setDName').value,
            username: document.getElementById('setUName').value.replace('@','').toLowerCase(),
            hideBirth: document.getElementById('setHideBirth').checked,
            hideUser: document.getElementById('setHideUser').checked
        }, { merge: true });
        
        alert("Настройки обновлены!");
    } catch (e) { alert("Ошибка сохранения"); }
};

window.logout = () => {
    fb.signOut(fb.auth).then(() => window.location.href = 'index.html');
};