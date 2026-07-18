const users = {
    INS001: {
        password: "cyber123",
        name: "Inspector A. Sharma",
        role: "Inspector"
    },
    ACP001: {
        password: "cyber123",
        name: "ACP R. Kumar",
        role: "ACP"
    },
    ANALYST01: {
        password: "cyber123",
        name: "Cyber Analyst P. Rao",
        role: "Cyber Analyst"
    }
};

const form = document.getElementById("loginForm");
const toggle = document.getElementById("togglePassword");
const password = document.getElementById("password");

toggle.addEventListener("click", () => {

    if (password.type === "password") {
        password.type = "text";
        toggle.innerHTML =
            '<span class="material-symbols-outlined">visibility_off</span>';
    } else {
        password.type = "password";
        toggle.innerHTML =
            '<span class="material-symbols-outlined">visibility</span>';
    }

});

form.addEventListener("submit", function (e) {

    e.preventDefault();

    const username = document
        .getElementById("username")
        .value
        .trim()
        .toUpperCase();

    const pass = password.value;

    if (!users[username]) {
        alert("Invalid Officer ID");
        return;
    }

    if (users[username].password !== pass) {
        alert("Incorrect Password");
        return;
    }

    localStorage.setItem(
        "cyberlegionUser",
        JSON.stringify(users[username])
    );

    window.location.href = "index.html";

});
const adminLink = document.getElementById("contactAdminLink");

if (adminLink) {
    adminLink.addEventListener("click", function (e) {
        e.preventDefault();

        alert(
`Police IT Administrator

For security reasons, officer passwords cannot be reset online.

Please contact your District Police System Administrator or Cyber Cell Administrator to reset your credentials.`
        );
    });
}