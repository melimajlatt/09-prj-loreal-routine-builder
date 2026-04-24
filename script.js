/* Get references to DOM elements */
const categoryFilter = document.getElementById("categoryFilter");
const productsContainer = document.getElementById("productsContainer");
const selectedProductsList = document.getElementById("selectedProductsList");
const selectedProductsCount = document.getElementById("selectedProductsCount");
const clearSelectionsButton = document.getElementById("clearSelections");
const generateRoutineButton = document.getElementById("generateRoutine");
const chatForm = document.getElementById("chatForm");
const chatWindow = document.getElementById("chatWindow");
const userInput = document.getElementById("userInput");

/* Save selected products so the routine stays after reload */
const STORAGE_KEY = "loreal-selected-products";

/* Keep the chat focused on beauty guidance */
const SYSTEM_MESSAGE =
  "You are a polished L'Oréal beauty advisor. Only answer questions about the generated routine, skincare, haircare, makeup, fragrance, and closely related beauty topics. Use the conversation history and the selected products as context. If a user asks about something unrelated, politely redirect them back to beauty advice. Keep your answers clear, practical, and well structured.";

let allProducts = [];
let visibleProducts = [];
let selectedProductIds = loadSelectedProductIds();
let routineGenerated = false;
let conversationHistory = [{ role: "system", content: SYSTEM_MESSAGE }];

/* Show initial placeholders before any category is chosen */
productsContainer.innerHTML = `
  <div class="placeholder-message">
    Select a category to browse products.
  </div>
`;

chatWindow.innerHTML = `
  <div class="chat-empty-state">
    Generate a routine to start a personalized beauty chat.
  </div>
`;

/* Load product data from JSON file */
async function loadProducts() {
  const response = await fetch("products.json");
  const data = await response.json();
  return data.products;
}

/* Read saved selections from localStorage */
function loadSelectedProductIds() {
  try {
    const savedIds = JSON.parse(localStorage.getItem(STORAGE_KEY));

    if (!Array.isArray(savedIds)) {
      return [];
    }

    return savedIds
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id));
  } catch (error) {
    return [];
  }
}

/* Save the current selection list */
function saveSelectedProductIds() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(selectedProductIds));
}

/* Format category text for display */
function formatCategoryLabel(category) {
  return category
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/* Get the API key from a secrets file if one exists */
function getOpenAIKey() {
  if (typeof OPENAI_API_KEY !== "undefined" && OPENAI_API_KEY) {
    return OPENAI_API_KEY;
  }

  if (typeof OPENAI_KEY !== "undefined" && OPENAI_KEY) {
    return OPENAI_KEY;
  }

  if (typeof API_KEY !== "undefined" && API_KEY) {
    return API_KEY;
  }

  return "";
}

/* Return the actual product objects for the selected ids */
function getSelectedProducts() {
  return allProducts.filter((product) => selectedProductIds.includes(product.id));
}

/* Update the selected products panel */
function renderSelectedProducts() {
  const selectedProducts = getSelectedProducts();

  selectedProductsCount.textContent = `${selectedProducts.length} item${
    selectedProducts.length === 1 ? "" : "s"
  }`;

  if (selectedProducts.length === 0) {
    selectedProductsList.innerHTML = `
      <p class="empty-selected-state">
        No products selected yet. Tap cards in the grid to build your routine.
      </p>
    `;
  } else {
    selectedProductsList.innerHTML = selectedProducts
      .map(
        (product) => `
          <div class="selected-product-item">
            <div>
              <strong>${product.name}</strong>
              <span>${product.brand} · ${formatCategoryLabel(product.category)}</span>
            </div>
            <button
              type="button"
              class="remove-selected-product"
              data-remove-id="${product.id}"
              aria-label="Remove ${product.name}"
            >
              Remove
            </button>
          </div>
        `
      )
      .join("");
  }

  generateRoutineButton.disabled = selectedProducts.length === 0;
}

/* Render the current product grid */
function renderProducts(products) {
  visibleProducts = products;

  if (products.length === 0) {
    productsContainer.innerHTML = `
      <div class="placeholder-message">
        Select a category to browse products.
      </div>
    `;
    return;
  }

  productsContainer.innerHTML = products
    .map((product) => {
      const isSelected = selectedProductIds.includes(product.id);
      const descriptionId = `description-${product.id}`;

      return `
        <article
          class="product-card ${isSelected ? "is-selected" : ""}"
          data-product-id="${product.id}"
          role="button"
          tabindex="0"
          aria-pressed="${isSelected}"
        >
          <div class="product-image-wrap">
            <img src="${product.image}" alt="${product.name}" />
            <span class="selection-chip">${isSelected ? "Selected" : "Tap to select"}</span>
          </div>
          <div class="product-info">
            <div class="product-meta">
              <span class="brand-pill">${product.brand}</span>
              <span class="category-pill">${formatCategoryLabel(product.category)}</span>
            </div>
            <h3>${product.name}</h3>
            <button
              type="button"
              class="details-toggle"
              aria-expanded="false"
              aria-controls="${descriptionId}"
            >
              View description
            </button>
            <p class="product-description" id="${descriptionId}" hidden>
              ${product.description}
            </p>
          </div>
        </article>
      `;
    })
    .join("");
}

/* Toggle the description without changing selection */
function toggleDescription(button) {
  const descriptionId = button.getAttribute("aria-controls");
  const description = document.getElementById(descriptionId);
  const isExpanded = button.getAttribute("aria-expanded") === "true";

  if (!description) {
    return;
  }

  button.setAttribute("aria-expanded", String(!isExpanded));
  button.textContent = isExpanded ? "View description" : "Hide description";
  description.hidden = isExpanded;
}

/* Add or remove a product from the saved selection */
function toggleProductSelection(productId) {
  if (selectedProductIds.includes(productId)) {
    selectedProductIds = selectedProductIds.filter((id) => id !== productId);
  } else {
    selectedProductIds = [...selectedProductIds, productId];
  }

  saveSelectedProductIds();
  renderSelectedProducts();
  renderProducts(visibleProducts);
}

/* Clear every selected product at once */
function clearSelections() {
  selectedProductIds = [];
  saveSelectedProductIds();
  renderSelectedProducts();
  renderProducts(visibleProducts);
}

/* Add a message bubble to the chat window */
function appendChatMessage(role, content) {
  if (chatWindow.querySelector(".chat-empty-state")) {
    chatWindow.innerHTML = "";
  }

  const message = document.createElement("div");
  message.className = `chat-message chat-message--${role}`;
  message.textContent = content;
  chatWindow.appendChild(message);
  chatWindow.scrollTop = chatWindow.scrollHeight;
  return message;
}

/* Ask OpenAI for a response using chat-completions */
async function getOpenAIResponse(messages) {
  const apiKey = getOpenAIKey();

  if (!apiKey) {
    throw new Error(
      "Add your OpenAI API key in secrets.js as OPENAI_API_KEY before generating a routine."
    );
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages,
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(
      errorData.error?.message || "The OpenAI request failed. Please try again."
    );
  }

  const data = await response.json();
  return data.choices[0].message.content.trim();
}

/* Build a routine from only the selected products */
async function generateRoutine() {
  const selectedProducts = getSelectedProducts();

  if (selectedProducts.length === 0) {
    appendChatMessage(
      "assistant",
      "Select at least one product before generating a routine."
    );
    return;
  }

  const selectedProductPayload = selectedProducts.map((product) => ({
    name: product.name,
    brand: product.brand,
    category: product.category,
    description: product.description,
  }));

  const prompt = `Create a personalized beauty routine using only the selected products JSON below. Organize the routine in a practical order, explain how and when to use each item, and keep the tone polished and easy to follow. If the selection is better suited for a morning or evening routine, say so clearly.

Selected products:
${JSON.stringify(selectedProductPayload, null, 2)}`;

  const loadingMessage = appendChatMessage("assistant", "Creating your routine...");
  generateRoutineButton.disabled = true;

  try {
    const routine = await getOpenAIResponse([
      { role: "system", content: SYSTEM_MESSAGE },
      { role: "user", content: prompt },
    ]);

    loadingMessage.textContent = routine;
    routineGenerated = true;
    conversationHistory = [
      { role: "system", content: SYSTEM_MESSAGE },
      { role: "user", content: prompt },
      { role: "assistant", content: routine },
    ];
  } catch (error) {
    loadingMessage.textContent = `Sorry, I could not generate the routine right now. ${error.message}`;
  } finally {
    renderSelectedProducts();
  }
}

/* Load the products and restore any saved selections */
async function initializeApp() {
  allProducts = await loadProducts();
  renderSelectedProducts();

  if (categoryFilter.value) {
    const filteredProducts = allProducts.filter(
      (product) => product.category === categoryFilter.value
    );

    renderProducts(filteredProducts);
  }
}

/* Filter and display products when category changes */
categoryFilter.addEventListener("change", (event) => {
  const selectedCategory = event.target.value;

  if (!selectedCategory) {
    productsContainer.innerHTML = `
      <div class="placeholder-message">
        Select a category to browse products.
      </div>
    `;
    visibleProducts = [];
    return;
  }

  const filteredProducts = allProducts.filter(
    (product) => product.category === selectedCategory
  );

  renderProducts(filteredProducts);
});

/* Click a card to select it, or use the toggle button for the description */
productsContainer.addEventListener("click", (event) => {
  const detailsButton = event.target.closest(".details-toggle");

  if (detailsButton) {
    event.stopPropagation();
    toggleDescription(detailsButton);
    return;
  }

  const card = event.target.closest(".product-card");

  if (!card) {
    return;
  }

  toggleProductSelection(Number(card.dataset.productId));
});

/* Make product cards keyboard accessible */
productsContainer.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") {
    return;
  }

  const card = event.target.closest(".product-card");

  if (!card || event.target.closest(".details-toggle")) {
    return;
  }

  event.preventDefault();
  toggleProductSelection(Number(card.dataset.productId));
});

/* Remove a product directly from the selected list */
selectedProductsList.addEventListener("click", (event) => {
  const removeButton = event.target.closest(".remove-selected-product");

  if (!removeButton) {
    return;
  }

  toggleProductSelection(Number(removeButton.dataset.removeId));
});

/* Clear all selected products */
clearSelectionsButton.addEventListener("click", clearSelections);

/* Generate a routine from the selected products */
generateRoutineButton.addEventListener("click", generateRoutine);

/* Send follow-up questions while keeping the full chat history */
chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const message = userInput.value.trim();

  if (!message) {
    return;
  }

  if (!routineGenerated) {
    appendChatMessage(
      "assistant",
      "Generate a routine first, then ask follow-up questions about skincare, haircare, makeup, fragrance, or the selected products."
    );
    userInput.value = "";
    return;
  }

  appendChatMessage("user", message);
  conversationHistory.push({ role: "user", content: message });
  userInput.value = "";

  const loadingMessage = appendChatMessage("assistant", "Thinking...");

  try {
    const reply = await getOpenAIResponse(conversationHistory);
    loadingMessage.textContent = reply;
    conversationHistory.push({ role: "assistant", content: reply });
  } catch (error) {
    loadingMessage.textContent = `Sorry, I could not answer that right now. ${error.message}`;
  }
});

initializeApp();