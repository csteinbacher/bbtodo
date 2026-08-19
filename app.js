const SUPABASE_URL = "https://eiqdwusgajcefvblqria.supabase.co";
const SUPABASE_KEY = "sb_publishable_1MPDETD3DhRW2HKbOpD9AQ_FRo0vlsH";
const API_URL = `${SUPABASE_URL}/rest/v1`;
const sharedCode = new URLSearchParams(window.location.search).get("list");

let lists = [];
let selectedListId = null;
let pendingTodoDeleteId = null;
let toastTimer;

const elements = {
  appCard: document.querySelector("#app-card"),
  addForm: document.querySelector("#add-form"),
  todoInput: document.querySelector("#new-todo"),
  todoList: document.querySelector("#todo-list"),
  emptyState: document.querySelector("#empty-state"),
  listsNav: document.querySelector("#lists-nav"),
  newListForm: document.querySelector("#new-list-form"),
  newListInput: document.querySelector("#new-list-name"),
  title: document.querySelector("#selected-list-title"),
  summary: document.querySelector("#list-summary"),
  sidebar: document.querySelector("#sidebar"),
  backdrop: document.querySelector("#sidebar-backdrop"),
  openSidebar: document.querySelector("#open-sidebar"),
  hideSidebar: document.querySelector("#hide-sidebar"),
  renameButton: document.querySelector("#rename-current"),
  shareButton: document.querySelector("#share-current"),
  renameDialog: document.querySelector("#rename-dialog"),
  renameForm: document.querySelector("#rename-form"),
  renameInput: document.querySelector("#rename-input"),
  cancelRename: document.querySelector("#cancel-rename"),
  deleteTodoDialog: document.querySelector("#delete-todo-dialog"),
  deleteTodoForm: document.querySelector("#delete-todo-form"),
  deleteTodoMessage: document.querySelector("#delete-todo-message"),
  cancelDeleteTodo: document.querySelector("#cancel-delete-todo"),
  toast: document.querySelector("#toast"),
};

async function api(path, options = {}) {
  const response = await fetch(`${API_URL}/${path}`, {
    method: options.method || "GET",
    headers: {
      apikey: SUPABASE_KEY,
      "Content-Type": "application/json",
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || error.details || `Database request failed (${response.status})`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

const selectedList = () => lists.find((list) => list.id === selectedListId);
const remainingCount = (list) => list.todos.filter((todo) => !todo.is_completed).length;

function showToast(message, isError = false) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle("error", isError);
  elements.toast.classList.add("show");
  toastTimer = setTimeout(() => elements.toast.classList.remove("show"), 2800);
}

async function run(action) {
  try {
    return await action();
  } catch (error) {
    console.error(error);
    showToast(error.message || "Something went wrong", true);
    return null;
  }
}

async function loadData() {
  elements.appCard.classList.add("loading");
  try {
    const listFilter = sharedCode ? `&share_code=eq.${encodeURIComponent(sharedCode)}` : "";
    const loadedLists = await api(`todo_lists?select=*&order=position.asc,created_at.asc${listFilter}`);
    if (sharedCode && loadedLists.length === 0) throw new Error("This shared list does not exist.");

    const loadedItems = loadedLists.length
      ? await api(`todo_items?select=*&list_id=in.(${loadedLists.map((list) => list.id).join(",")})&order=position.asc,created_at.asc`)
      : [];

    lists = loadedLists.map((list) => ({
      ...list,
      todos: loadedItems.filter((todo) => todo.list_id === list.id),
    }));
    selectedListId = lists[0]?.id || null;
    if (sharedCode) {
      document.body.classList.add("shared-view");
      elements.appCard.classList.add("sidebar-hidden");
    }
    render();
  } finally {
    elements.appCard.classList.remove("loading");
  }
}

function renderLists() {
  elements.listsNav.replaceChildren();
  lists.forEach((list) => {
    const row = document.createElement("div");
    row.className = `list-row${list.id === selectedListId ? " selected" : ""}`;
    const select = document.createElement("button");
    select.className = "list-select";
    select.type = "button";
    select.setAttribute("aria-current", list.id === selectedListId ? "page" : "false");
    select.innerHTML = `<span class="list-dot" aria-hidden="true"></span><span class="list-name"></span><span class="list-count">${remainingCount(list)}</span>`;
    select.querySelector(".list-name").textContent = list.name;
    select.addEventListener("click", () => {
      selectedListId = list.id;
      closeSidebar();
      render();
    });
    const remove = document.createElement("button");
    remove.className = "remove-list";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Delete list: ${list.name}`);
    remove.title = "Delete list";
    remove.addEventListener("click", () => deleteList(list));
    row.append(select, remove);
    elements.listsNav.append(row);
  });
}

function renderTodos() {
  const list = selectedList();
  elements.todoList.replaceChildren();
  if (!list) {
    elements.title.textContent = "No lists yet";
    elements.summary.textContent = sharedCode ? "The link may be invalid." : "Create a list to get started.";
    elements.addForm.hidden = true;
    elements.renameButton.hidden = true;
    elements.shareButton.hidden = true;
    elements.emptyState.hidden = true;
    return;
  }
  elements.addForm.hidden = false;
  elements.renameButton.hidden = false;
  elements.shareButton.hidden = Boolean(sharedCode);
  elements.title.textContent = list.name;
  elements.summary.textContent = `${list.todos.length} ${list.todos.length === 1 ? "task" : "tasks"} in this list`;

  list.todos.forEach((todo) => {
    const item = document.createElement("li");
    item.dataset.todoId = todo.id;
    if (todo.is_completed) item.classList.add("completed");
    const grip = document.createElement("button");
    grip.className = "drag-handle";
    grip.type = "button";
    grip.innerHTML = "<span></span><span></span><span></span>";
    grip.setAttribute("aria-label", `Reorder: ${todo.title}`);
    grip.title = "Drag to reorder";
    grip.addEventListener("pointerdown", (event) => beginReorder(event, item, grip));
    const check = document.createElement("button");
    check.className = "check";
    check.type = "button";
    check.textContent = todo.is_completed ? "✓" : "";
    check.setAttribute("aria-label", `${todo.is_completed ? "Mark active" : "Mark complete"}: ${todo.title}`);
    check.addEventListener("click", () => toggleTodo(todo));
    const content = document.createElement("div");
    content.className = "todo-content";
    renderTodoContent(content, todo);
    enableInlineEditing(content, todo);
    const remove = document.createElement("button");
    remove.className = "delete";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Delete: ${todo.title}`);
    remove.addEventListener("click", () => openTodoDeleteDialog(todo));
    item.append(grip, check, content, remove);
    elements.todoList.append(item);
  });
  elements.emptyState.hidden = list.todos.length !== 0;
}

function renderTodoContent(content, todo) {
  content.replaceChildren();
  const urlMatch = todo.title.match(/https?:\/\/[^\s]+/i);
  const text = urlMatch ? todo.title.replace(urlMatch[0], "").trim() : todo.title;

  if (text) {
    const label = document.createElement("span");
    label.className = "todo-title";
    label.textContent = text;
    content.append(label);
  }

  if (urlMatch) {
    const imageFrame = document.createElement("div");
    imageFrame.className = "todo-image-frame";
    const image = document.createElement("img");
    image.className = "todo-image";
    image.src = urlMatch[0];
    image.alt = text || "Image attached to task";
    image.loading = "lazy";
    image.addEventListener("error", () => {
      imageFrame.remove();
      if (!text) {
        const fallback = document.createElement("span");
        fallback.className = "todo-title image-error";
        fallback.textContent = todo.title;
        content.append(fallback);
      }
    });
    imageFrame.append(image);
    content.append(imageFrame);
  }
}

function enableInlineEditing(content, todo) {
  let lastTouch = 0;
  content.title = "Double-click to edit";
  content.addEventListener("dblclick", (event) => {
    event.preventDefault();
    beginInlineEdit(content, todo);
  });
  content.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "touch") return;
    const now = Date.now();
    if (now - lastTouch < 350) {
      event.preventDefault();
      lastTouch = 0;
      beginInlineEdit(content, todo);
    } else {
      lastTouch = now;
    }
  });
}

function beginInlineEdit(content, todo) {
  if (content.querySelector("input")) return;
  const input = document.createElement("input");
  input.className = "inline-todo-input";
  input.value = todo.title;
  input.setAttribute("aria-label", "Edit task");
  content.replaceChildren(input);
  input.focus();
  input.select();
  let cancelled = false;
  let saving = false;

  async function save() {
    if (cancelled || saving) return;
    const title = input.value.trim();
    if (!title || title === todo.title) {
      render();
      return;
    }
    saving = true;
    const saved = await run(async () => {
      await api(`todo_items?id=eq.${todo.id}`, { method:"PATCH", body:{ title } });
      todo.title = title;
      render();
      showToast("Task updated");
      return true;
    });
    if (!saved) {
      saving = false;
      render();
    }
  }

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      cancelled = true;
      render();
    }
  });
  input.addEventListener("blur", save, { once:true });
}

function render() {
  renderLists();
  renderTodos();
}

async function createList(name) {
  const rows = await api("todo_lists?select=*", {
    method: "POST",
    prefer: "return=representation",
    body: { name, position: lists.length },
  });
  const list = { ...rows[0], todos: [] };
  lists.push(list);
  selectedListId = list.id;
  render();
}

async function deleteList(list) {
  if (!window.confirm(`Delete “${list.name}” and all of its tasks?`)) return;
  const success = await run(async () => {
    await api(`todo_lists?id=eq.${list.id}`, { method: "DELETE" });
    lists = lists.filter((item) => item.id !== list.id);
    if (selectedListId === list.id) selectedListId = lists[0]?.id || null;
    render();
    showToast("List deleted");
    return true;
  });
  return success;
}

async function toggleTodo(todo) {
  const nextValue = !todo.is_completed;
  await run(async () => {
    await api(`todo_items?id=eq.${todo.id}`, { method: "PATCH", body: { is_completed: nextValue } });
    todo.is_completed = nextValue;
    render();
  });
}

function beginReorder(event, item) {
  if (event.button !== 0) return;
  event.preventDefault();
  const pointerId = event.pointerId;
  const startX = event.clientX;
  const startY = event.clientY;
  const rect = item.getBoundingClientRect();
  const offsetY = event.clientY - rect.top;
  let dragging = false;
  let placeholder;

  function startDragging() {
    dragging = true;
    placeholder = document.createElement("li");
    placeholder.className = "drop-placeholder";
    placeholder.style.height = `${rect.height}px`;
    item.before(placeholder);
    item.classList.add("dragging");
    Object.assign(item.style, { position:"fixed", left:`${rect.left}px`, top:`${rect.top}px`, width:`${rect.width}px`, height:`${rect.height}px` });
    document.body.append(item);
    document.body.classList.add("is-reordering");
  }
  function move(moveEvent) {
    if (moveEvent.pointerId !== pointerId) return;
    if (!dragging && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 5) return;
    if (!dragging) startDragging();
    moveEvent.preventDefault();
    item.style.top = `${moveEvent.clientY - offsetY}px`;
    const rows = [...elements.todoList.querySelectorAll("li:not(.drop-placeholder)")];
    const nextRow = rows.find((row) => { const box = row.getBoundingClientRect(); return moveEvent.clientY < box.top + box.height / 2; });
    elements.todoList.insertBefore(placeholder, nextRow || null);
    const scrollArea = elements.todoList.closest(".todo-panel");
    const scrollRect = scrollArea.getBoundingClientRect();
    if (moveEvent.clientY < scrollRect.top + 65) scrollArea.scrollBy(0, -12);
    if (moveEvent.clientY > scrollRect.bottom - 65) scrollArea.scrollBy(0, 12);
  }
  async function finish(finishEvent) {
    if (finishEvent.pointerId !== pointerId) return;
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", finish);
    document.removeEventListener("pointercancel", finish);
    if (!dragging) return;
    placeholder.before(item);
    placeholder.remove();
    item.classList.remove("dragging");
    item.removeAttribute("style");
    document.body.classList.remove("is-reordering");
    const order = [...elements.todoList.children].map((row) => row.dataset.todoId);
    const list = selectedList();
    list.todos.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    renderLists();
    await run(async () => {
      await Promise.all(list.todos.map((todo, position) => api(`todo_items?id=eq.${todo.id}`, { method:"PATCH", body:{ position } })));
    });
  }
  document.addEventListener("pointermove", move, { passive:false });
  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);
}

function openTodoDeleteDialog(todo) {
  pendingTodoDeleteId = todo.id;
  elements.deleteTodoMessage.textContent = `“${todo.title}” will be permanently removed from this list.`;
  elements.deleteTodoDialog.showModal();
}

function openSidebar() { elements.sidebar.classList.add("open"); elements.backdrop.classList.add("open"); }
function closeSidebar() { elements.sidebar.classList.remove("open"); elements.backdrop.classList.remove("open"); }
function showListsPanel() {
  if (window.matchMedia("(max-width: 760px)").matches) return openSidebar();
  elements.appCard.classList.remove("sidebar-hidden");
}
function hideListsPanel() {
  if (window.matchMedia("(max-width: 760px)").matches) return closeSidebar();
  elements.appCard.classList.add("sidebar-hidden");
}

elements.newListForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = elements.newListInput.value.trim();
  if (!name) return;
  const created = await run(() => createList(name));
  if (created !== null) elements.newListInput.value = "";
});

elements.addForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const title = elements.todoInput.value.trim();
  const list = selectedList();
  if (!title || !list) return;
  await run(async () => {
    const firstPosition = Number(list.todos[0]?.position);
    const position = Number.isFinite(firstPosition) ? firstPosition - 1 : 0;
    const rows = await api("todo_items?select=*", { method:"POST", prefer:"return=representation", body:{ list_id:list.id, title, position } });
    list.todos.unshift(rows[0]);
    elements.todoInput.value = "";
    render();
  });
});

elements.renameButton.addEventListener("click", () => {
  elements.renameInput.value = selectedList().name;
  elements.renameDialog.showModal();
  elements.renameInput.select();
});
elements.renameForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = elements.renameInput.value.trim();
  const list = selectedList();
  if (!name || !list) return;
  await run(async () => {
    await api(`todo_lists?id=eq.${list.id}`, { method:"PATCH", body:{ name } });
    list.name = name;
    elements.renameDialog.close();
    render();
  });
});
elements.cancelRename.addEventListener("click", () => elements.renameDialog.close());

elements.deleteTodoForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = pendingTodoDeleteId;
  if (!id) return;
  await run(async () => {
    await api(`todo_items?id=eq.${id}`, { method:"DELETE" });
    const list = selectedList();
    list.todos = list.todos.filter((todo) => todo.id !== id);
    pendingTodoDeleteId = null;
    elements.deleteTodoDialog.close();
    render();
    showToast("Task deleted");
  });
});
elements.cancelDeleteTodo.addEventListener("click", () => { pendingTodoDeleteId = null; elements.deleteTodoDialog.close(); });

elements.shareButton.addEventListener("click", async () => {
  const list = selectedList();
  if (!list) return;
  const url = new URL(window.location.href);
  url.search = "";
  url.searchParams.set("list", list.share_code);
  try {
    await navigator.clipboard.writeText(url.href);
    showToast("List link copied");
  } catch {
    window.prompt("Copy this list link:", url.href);
  }
});

elements.openSidebar.addEventListener("click", showListsPanel);
elements.hideSidebar.addEventListener("click", hideListsPanel);
elements.backdrop.addEventListener("click", closeSidebar);
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeSidebar(); });

run(loadData);
