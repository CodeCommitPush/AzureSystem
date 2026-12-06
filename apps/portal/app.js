"use strict";

const status = document.getElementById("status");

document.querySelectorAll("[data-app]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    status.textContent = link.dataset.app + " is not available yet. Coming soon.";
  });
});
