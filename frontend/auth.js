const AUTH_SERVICE_URL = 'http://localhost:5001';

function clearAuthData() {
    console.log("Clearing auth data...");
    localStorage.clear();
}

/**
 * Сохранение токена и имени пользователя
 * @param {string} token - JWT токен
 * @param {string} username - Имя пользователя
 */

function saveAuthData(token, username) {
    if (!token || !username) {
        console.error("Cannot save auth data: missing token or username.");
        return;
    }
    clearAuthData();
    localStorage.setItem('authToken', token);
    localStorage.setItem('username', username);
    console.log("Auth data saved:", { token, username });
}

/**
 * Регистрация пользователя
 * @param {string} username - Имя пользователя
 * @param {string} password - Пароль
 * @param {string} email - Email пользователя
 */

async function register(username, password, email) {
    try {
        const response = await fetch(`${AUTH_SERVICE_URL}/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password, email }),
        });

        const result = await response.json();
        console.log("Server response (register):", result);

        if (response.ok) {
            console.log("Registration successful:", result);

            saveAuthData(result.token, username);

            return { success: true, message: "Registration successful!" };
        } else {
            console.log("Registration failed:", result);
            return { success: false, message: result.error || "Registration failed" };
        }
    } catch (error) {
        console.error("An error occurred during registration:", error);
        return { success: false, message: "An error occurred during registration." };
    }
}

/**
 * Логин пользователя
 * @param {string} username - Имя пользователя
 * @param {string} password - Пароль
 */

async function login(username, password) {
    try {
        const response = await fetch(`${AUTH_SERVICE_URL}/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ username, password }),
        });

        const result = await response.json();
        console.log("Server response (login):", result);

        if (response.ok) {
            console.log("Login successful, received token:", result.token);

            saveAuthData(result.token, username);

            return { success: true, token: result.token };
        } else {
            console.log("Login failed:", result);
            return { success: false, message: result.error || "Login failed" };
        }
    } catch (error) {
        console.error("An error occurred during login:", error);
        return { success: false, message: "An error occurred during login." };
    }
}

async function verifyAuthAndLoadProfile() {
    const authToken = localStorage.getItem('authToken');
    const username = localStorage.getItem('username');

    if (!authToken || !username) {
        console.error("Missing authToken or username. Redirecting to login...");
        clearAuthData();
        window.location.href = '/login.html';
        return;
    }

    try {
        const decodedToken = JSON.parse(atob(authToken.split('.')[1]));
        const usernameFromToken = decodedToken.username;

        if (usernameFromToken !== username) {
            console.warn(
                `Mismatch: Token username (${usernameFromToken}) does not match localStorage username (${username}).`
            );
            localStorage.setItem('username', usernameFromToken);
        }

        console.log("Token and username match. Loading profile...");
        const profileData = await fetchProfileData(authToken, usernameFromToken);
        updateProfileUI(profileData);
    } catch (error) {
        console.error("Error verifying token or fetching profile:", error);
        clearAuthData();
        window.location.href = '/login.html';
    }
}

document.getElementById("loginButton")?.addEventListener("click", async (event) => {
    event.preventDefault();

    const username = document.getElementById("loginUsername")?.value.trim();
    const password = document.getElementById("loginPassword")?.value.trim();

    console.log("Login button clicked.");

    if (!username || !password) {
        alert("Please enter both username and password.");
        return;
    }

    try {
        const result = await login(username, password);
        if (result.success) {
            alert("Login successful!");
            window.location.href = "index.html";
        } else {
            alert("Login failed: " + result.message);
        }
    } catch (error) {
        console.error("An error occurred during login:", error);
        alert("An error occurred during login.");
    }
});

document.getElementById("registerButton")?.addEventListener("click", async (event) => {
    event.preventDefault();

    const username = document.getElementById("username")?.value.trim();
    const password = document.getElementById("password")?.value.trim();
    const email = document.getElementById("email")?.value.trim();

    console.log("Register button clicked.");

    if (!username || !password || !email) {
        alert("Please fill out all fields.");
        return;
    }

    try {
        const result = await register(username, password, email);
        if (result.success) {
            alert("Registration successful!");
            window.location.href = "index.html";
        } else {
            alert("Registration failed: " + result.message);
        }
    } catch (error) {
        console.error("An error occurred during registration:", error);
        alert("An error occurred during registration.");
    }
});

