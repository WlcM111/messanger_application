
const CONTACT_SERVICE_URL = 'http://localhost:5005';

// Функция для поиска пользователей
async function searchUsers(query, currentUser) {
    const searchResults = document.getElementById('searchResults');
    searchResults.innerHTML = '';

    if (!query) {
        alert('Please enter a username to search.');
        return [];
    }

    try {
        const response = await fetch(`${CONTACT_SERVICE_URL}/search?username=${query}&current_user=${currentUser}`);
        if (!response.ok) throw new Error(`Server returned ${response.status}: ${response.statusText}`);

        const data = await response.json();

        if (data.users && data.users.length > 0) {
            data.users.forEach(user => {
                const userItem = document.createElement('div');
                userItem.textContent = `${user.username} (${user.email})`;
                userItem.classList.add('user-item');
                userItem.addEventListener('click', () => {
                    document.getElementById('selectedChatUserID').value = user.username;
                    document.getElementById('chatWithName').textContent = `Chat with ${user.username}`;
                    addChatToList(user.username, user.username);
                    document.getElementById('addContactModal').classList.add('hidden');
                });
                searchResults.appendChild(userItem);
            });
            return data.users;
        } else {
            searchResults.innerHTML = '<p>No users found.</p>';
            return [];
        }
    } catch (error) {
        console.error('Error searching for users:', error);
        alert('An error occurred while searching for users.');
        return [];
    }
}

export { searchUsers };
