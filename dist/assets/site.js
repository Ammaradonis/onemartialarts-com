(function () {
  const body = document.body;
  const menuToggle = document.querySelector(".menu-toggle");
  const primaryNav = document.querySelector(".primary-nav");

  if (menuToggle && primaryNav) {
    menuToggle.addEventListener("click", () => {
      const isOpen = body.classList.toggle("nav-open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
    });
  }

  document.querySelectorAll(".nav-group > button").forEach((button) => {
    button.addEventListener("click", () => {
      const group = button.closest(".nav-group");
      const wasOpen = group.classList.contains("open");
      document.querySelectorAll(".nav-group.open").forEach((item) => item.classList.remove("open"));
      if (!wasOpen) {
        group.classList.add("open");
      }
    });
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".nav-group")) {
      document.querySelectorAll(".nav-group.open").forEach((item) => item.classList.remove("open"));
    }
  });

  document.querySelectorAll(".indiv-faq, .faq-item").forEach((faq, index) => {
    const question = faq.querySelector(".faq-question, summary, h3, h4");
    const answer = faq.querySelector(".faq-answer");
    if (!question || !answer) {
      return;
    }
    faq.classList.toggle("open", index === 0);
    question.setAttribute("tabindex", "0");
    question.setAttribute("role", "button");
    question.setAttribute("aria-expanded", String(index === 0));
    const toggle = () => {
      const isOpen = faq.classList.toggle("open");
      question.setAttribute("aria-expanded", String(isOpen));
    };
    question.addEventListener("click", toggle);
    question.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggle();
      }
    });
  });

  document.querySelectorAll("form").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      let notice = form.querySelector(".form-notice");
      if (!notice) {
        notice = document.createElement("div");
        notice.className = "form-notice";
        form.appendChild(notice);
      }
      notice.textContent = "Thank you. One Martial Arts will follow up with class schedule and pricing details.";
    });
  });

  const accessibilityToggle = document.querySelector(".accessibility-toggle");
  const accessibilityControls = document.querySelector(".accessibility-controls");
  let textScale = 1;

  if (accessibilityToggle && accessibilityControls) {
    accessibilityToggle.addEventListener("click", () => {
      const isHidden = accessibilityControls.hasAttribute("hidden");
      accessibilityControls.toggleAttribute("hidden", !isHidden);
      accessibilityToggle.setAttribute("aria-expanded", String(isHidden));
    });
  }

  document.querySelectorAll("[data-accessibility]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.getAttribute("data-accessibility");
      if (action === "increase") {
        textScale = Math.min(1.25, textScale + 0.05);
      }
      if (action === "decrease") {
        textScale = Math.max(0.9, textScale - 0.05);
      }
      if (action === "grayscale") {
        body.classList.toggle("a11y-grayscale");
      }
      if (action === "contrast") {
        body.classList.toggle("a11y-contrast");
      }
      if (action === "underline") {
        body.classList.toggle("a11y-underline");
      }
      if (action === "readable") {
        body.classList.toggle("a11y-readable");
      }
      if (action === "reset") {
        textScale = 1;
        body.classList.remove("a11y-grayscale", "a11y-contrast", "a11y-underline", "a11y-readable");
      }
      document.documentElement.style.setProperty("--text-scale", textScale);
    });
  });
})();
