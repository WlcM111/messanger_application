const SETTINGS_SERVICE_URL = 'http://localhost:5003';

async function uploadAvatar(authToken, username, file) {
    const formData = new FormData();
    formData.append('avatar', file);

    try {
        const response = await fetch(`${SETTINGS_SERVICE_URL}/upload-avatar`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`
            },
            body: formData
        });

        if (!response.ok) {
            throw new Error(`Failed to upload avatar: ${response.status} ${response.statusText}`);
        }

        return await response.json();
    } catch (error) {
        console.error("Error uploading avatar:", error);
        throw error;
    }
}

async function updateProfile(authToken, profileData) {
    try {
        const response = await fetch(`${SETTINGS_SERVICE_URL}/update-profile`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(profileData)
        });

        if (!response.ok) {
            throw new Error(`Failed to update profile: ${response.status} ${response.statusText}`);
        }

        return await response.json();
    } catch (error) {
        console.error("Error updating profile:", error);
        throw error;
    }
}

async function fetchProfileData(authToken, username) {
    try {
        const response = await fetch(`${SETTINGS_SERVICE_URL}/profile-data/${username}`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (!response.ok) {
            if (response.status === 403) {
                console.error(
                    `Access forbidden: Token username might not match the requested username (${username}).`
                );
                throw new Error('Access forbidden: token mismatch.');
            }
            if (response.status === 401) {
                console.error('Unauthorized: Invalid or expired token.');
                throw new Error('Unauthorized: Invalid token.');
            }
            if (response.status === 404) {
                console.error('User not found in the database.');
                throw new Error('User not found.');
            }
            throw new Error(`Failed to fetch profile data: ${response.status} ${response.statusText}`);
        }

        return await response.json();
    } catch (error) {
        console.error("Error fetching profile data:", error);
        throw error;
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    const profileAvatar = document.getElementById('profileAvatar');
    const profileUsername = document.getElementById('profileUsername');

    profileUsername.textContent = 'Loading...';

    const authToken = localStorage.getItem('authToken');

    if (!authToken) {
        console.error('Auth token is missing.');
        localStorage.clear();
        return;
    }

    try {
        const decodedToken = JSON.parse(atob(authToken.split('.')[1]));
        const usernameFromToken = decodedToken.username;
        const usernameFromLocalStorage = localStorage.getItem('username');

        if (usernameFromToken !== usernameFromLocalStorage) {
            console.warn(`Mismatch: Token username (${usernameFromToken}) does not match localStorage username (${usernameFromLocalStorage}).`);
            localStorage.setItem('username', usernameFromToken);
        }

        console.log('Token username:', usernameFromToken);
        console.log('Username from localStorage:', localStorage.getItem('username'));

        const profileData = await fetchProfileData(authToken, usernameFromToken);

        profileUsername.textContent = profileData.username || 'Unknown';
        profileAvatar.src = profileData.avatar_url || 'https://via.placeholder.com/256';

        console.log('Profile data successfully loaded.');
    } catch (error) {
        profileUsername.textContent = 'Error fetching profile.';
        console.error('Error:', error);
    }
});
