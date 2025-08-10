// URL WebSocket сервера
const WEBSOCKET_URL = 'ws://localhost:8081/ws';
const CONTACT_SERVICE_URL = 'http://localhost:5005';

// DOM-элементы
const currentUserID = document.getElementById('currentUserID');
const selectedChatUserID = document.getElementById('selectedChatUserID');
const chatWithName = document.getElementById('chatWithName');
const chatsList = document.getElementById('chats');
const messagesList = document.getElementById('messagesList');
const messageInput = document.getElementById('messageInput');
const sendMessageButton = document.getElementById('sendMessageButton');
const addContactButton = document.getElementById('addContactButton');
const closeModalButton = document.getElementById('closeModalButton');
const addContactModal = document.getElementById('addContactModal');
const searchButton = document.getElementById('searchButton');
const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');

const currentUser = localStorage.getItem('username') || 'testuser000';
currentUserID.value = currentUser;
let activeChatUserID = null;
let ws = null;

const SECRET_KEY = 'wlcm666'; //Пример ключа шифрования

// Локальное хранилище для сохранения чатов и сообщений
let chatsCache = [];
let messagesCache = {};

// Функция для подключения WebSocket
function connectWebSocket() {
    ws = new WebSocket(WEBSOCKET_URL);

    ws.onopen = () => {
        console.log('WebSocket connection established');
        console.log(currentUser)
        updateChats();
    };

    ws.onmessage = (event) => {
        const response = JSON.parse(event.data);
        handleWebSocketResponse(response);
    };

    ws.onerror = (error) => {
        console.error('WebSocket error:', error);
    };

    ws.onclose = () => {
        console.log('WebSocket connection closed. Reconnecting...');
        setTimeout(connectWebSocket, 3000);
    };
}

function handleWebSocketResponse(response) {
    if (response.status === 'error') {
        console.error('Server error:', response.message);
        return;
    }

    const action = response.action;
    console.log(action)
    if (!action) {
        console.warn('Unknown action in response:', response);
        return;
    }

    switch (action) {
        case 'get_chats':
            updateChatList(response.message);
            break;
        case 'get_all_messages':
            messagesCache[activeChatUserID] = response.message;
            displayMessages(response.message);
            break;
        case 'send_text':
            console.log('Message sent successfully');
            break;
        case 'new_message':
            handleNewMessage(response);
            break
        default:
            console.warn('Unknown action:', action);
    }
}

function handleNewMessage(message) {
    const { sender, recipient, content } = message;
    if (!messagesCache[sender]) messagesCache[sender] = [];
        messagesCache[sender].push({
            sender: sender,
            message: content
        });

    if (currentUser === recipient) {

        const decryptedContent = decryptMessage(content);
        const messageElement = document.createElement('div');
        messageElement.className = sender === currentUser ? 'message sent' : 'message received';
        messageElement.textContent = decryptedContent;
        messagesList.appendChild(messageElement);
        messagesList.scrollTop = messagesList.scrollHeight;
    } else {
        console.log(`New message from ${sender}:`, decryptMessage(content));
    }
}

// Функция для обновления списка чатов
function updateChatList(chats) {
    chatsList.innerHTML = ''; 
    if (!chats || chats.length === 0) {
        const emptyChatElement = document.createElement('div');
        emptyChatElement.className = 'empty-chat';
        emptyChatElement.textContent = 'You have not added contacts yet';
        chatsList.appendChild(emptyChatElement);
        return;
    }

    chatsCache = chats;
    chats.forEach(chat => addChatToList(chat));
}


function updateChats() {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ action: 'get_chats', senderID: currentUser }));
}

function addChatToList(chatUserID) {
    if (document.querySelector(`[data-chat-id="${chatUserID}"]`)) return;

    const chatItem = document.createElement('div');
    chatItem.className = 'chat-item';
    chatItem.dataset.chatId = chatUserID;
    chatItem.textContent = chatUserID;
    chatItem.addEventListener('click', () => loadChat(chatUserID));
    chatsList.appendChild(chatItem);
}

function loadChat(recipientID) {
    if (!ws || ws.readyState !== WebSocket.OPEN || activeChatUserID === recipientID) return;

    activeChatUserID = recipientID;
    messagesList.innerHTML = '';
    chatWithName.textContent = `Chat with ${recipientID}`;
    selectedChatUserID.value = recipientID;

    if (messagesCache[recipientID]) {
        displayMessages(messagesCache[recipientID]);
    } else {
        ws.send(JSON.stringify({
            action: 'get_all_messages',
            senderID: currentUser,
            recipientID,
        }));
    }
}

// Функция для отображения сообщений
function displayMessages(messages) {
    messagesList.innerHTML = '';

    messages.forEach(msg => {
        const content = typeof msg.message === 'string' ? msg : msg.message;
        const decryptedContent = decryptMessage(content.message);
        const messageElement = document.createElement('div');
    
        messageElement.className = msg.sender === currentUser ? 'message sent' : 'message received';
        if (content.senderID  === currentUser) {
            messageElement.textContent = `${currentUser}: ` + decryptedContent;
        } else {
            messageElement.textContent = `${activeChatUserID}: ` + decryptedContent;
        }
        messagesList.appendChild(messageElement);
    });

    messagesList.scrollTop = messagesList.scrollHeight;
}

function dateToUnix(date) {
    if (!(date instanceof Date)) {
      throw new Error("Аргумент должен быть объектом Date.");
    }
  
    return Math.floor(date.getTime() / 1000);
  }


// Функция для отправки сообщения
sendMessageButton.addEventListener('click', () => {
    const recipientID = selectedChatUserID.value;
    const message = messageInput.value.trim();

    if (!recipientID) {
        alert('Please select a chat first.');
        return;
    }

    if (!message) {
        alert('Message cannot be empty.');
        return;
    }
    const now = new Date();
    const timestamp = dateToUnix(now).toString()
    console.log("New message with timestamp: " + timestamp)
    console.log(message);
    const encryptedMessage = encryptMessage(message);
    console.log(encryptedMessage);

    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            action: 'send_text',
            senderID: currentUser,
            recipientID,
            message: encryptedMessage,
            timestamp: timestamp
        }));

        const messageElement = document.createElement('div');
        messageElement.className = 'message sent';
        messageElement.textContent = `${now} `+ `${currentUser}: ` + message;
        messagesList.appendChild(messageElement);
        messagesList.scrollTop = messagesList.scrollHeight;
        messageInput.value = '';
    } else {
        alert('WebSocket is not connected.');
    }
});


function encryptMessage(message) {

    try {
        const encrypted = CryptoJS.AES.encrypt(message, SECRET_KEY).toString();
        return encrypted;
    } catch (error) {
        console.error('Error encrypting message:', error);
        return message;
    }
}

function decryptMessage(encryptedMessage) {
    try {
        const bytes = CryptoJS.AES.decrypt(encryptedMessage, SECRET_KEY);
        const decrypted = bytes.toString(CryptoJS.enc.Utf8);
        return decrypted;
    } catch (error) {
        console.error('Error decrypting message:', error);
        return '[Decryption failed]';
    }
}

// Функция для поиска пользователей через API
async function searchUsers(query, currentUser) {
    if (!query) {
        alert('Please enter a username to search.');
        return [];
    }

    try {
        const response = await fetch(`${CONTACT_SERVICE_URL}/search?username=${query}&current_user=${currentUser}`);
        if (!response.ok) {
            if (response.status === 404) {
                return [];
            }
            throw new Error(`Server returned ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();
        return data.users || [];
    } catch (error) {
        console.error('Error searching for users:', error);
        alert('An error occurred while searching for users.');
        return [];
    }
}

document.addEventListener('DOMContentLoaded', () => {

// Обработчик для открытия модального окна добавления контакта
addContactButton.addEventListener('click', () => {
    console.log('Add Contact Button Clicked');
    addContactModal.classList.remove('hidden');
});

// Обработчик для закрытия модального окна
closeModalButton.addEventListener('click', () => {
    addContactModal.classList.add('hidden');
});

// Обработчик для поиска пользователей
searchButton.addEventListener('click', async () => {
    const query = searchInput.value.trim();
    searchResults.innerHTML = '';

    if (!query) {
        searchResults.innerHTML = '<p>Please enter a username.</p>'; 
        return;
    }

    const users = await searchUsers(query, currentUser);

    if (users.length > 0) {
        users.forEach(user => {
            const userItem = document.createElement('div');
            userItem.textContent = `${user.username} (${user.email})`;
            userItem.classList.add('user-item');

            userItem.addEventListener('click', () => {
                selectedChatUserID.value = user.username;
                chatWithName.textContent = `Chat with ${user.username}`;
                addChatToList(user.username);
                addContactModal.classList.add('hidden');
            });
            searchResults.appendChild(userItem);
        });
    } else {
        searchResults.innerHTML = '<p>No users found.</p>';
    }
});
})

connectWebSocket();
