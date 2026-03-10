// IIFE - All variables are localized inside it
(function () {
  // esbuild or parcel for using reactjs because reactjs can be used to make a much
  // nicer UI logic without callbacks, functions, ui update functions, ...

  // Can persistently store data using indexeddb API
  // https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB

  function initDatabase() {
    // IF NOT EXISTS prevents errors if you run this multiple times
    alasql(
      "CREATE TABLE IF NOT EXISTS users (id INT, name STRING, email STRING)",
    );
    alasql(
      "CREATE TABLE IF NOT EXISTS settings (id INT,theme STRING, notifications BOOLEAN)",
    );

    const userCount = alasql("SELECT VALUE COUNT(*) FROM users");
    if (userCount === 0) {
      alasql("INSERT INTO users VALUES (1, 'Admin', 'admin@example.com')");
      alasql("INSERT INTO settings VALUES (1,'dark', true)");
    }

    console.log("Database ready. Current tables:", alasql.tables);
  }

  initDatabase();

  const loadSession = document.querySelector("#load-session");
  const createDownloadableSession = document.querySelector(
    "#create-downloadable-session",
  );
  const fileContainer = document.querySelector("#file-container");
  const dataSettings = document.querySelector("#data-settings");
  const dataUsers = document.querySelector("#data-users");

  createDownloadableSession.addEventListener("click", () => {
    const currentState = {
      users: alasql("SELECT * FROM users"),
      settings: alasql("SELECT * FROM settings"),
    };

    // 1. Manually stringify to guarantee the JSON structure
    const dbState = JSON.stringify(currentState);
    const blob = new Blob([dbState], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    // 2. Trigger the download instantly
    const downloadLink = document.createElement("a");
    downloadLink.href = url;
    downloadLink.download = `alasql-session-${Date.now()}.json`;
    downloadLink.style.display = "none";

    document.body.appendChild(downloadLink);
    downloadLink.click();

    // 3. Clean up
    document.body.removeChild(downloadLink);
    URL.revokeObjectURL(url);
  });

  function triggerDbUpdate(actionName) {
    const updateEvent = new CustomEvent("db-updated", {
      detail: {
        action: actionName,
        time: new Date().toLocaleTimeString(),
      },
    });

    document.dispatchEvent(updateEvent);
  }

  loadSession.addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;

    // 1. Use the browser's native FileReader, which ignores dev servers completely
    const reader = new FileReader();

    reader.addEventListener("load", (e) => {
      try {
        // Because we used pure JSON.stringify to save, we know exactly what this object looks like
        const sessionData = JSON.parse(e.target.result);

        if (!sessionData) {
          console.error("Could not read session data.");
          return;
        }

        // Safely overwrite just the data arrays, keeping the database engine completely intact
        if (sessionData.users) {
          alasql.tables.users.data = sessionData.users;
        }

        if (sessionData.settings) {
          alasql.tables.settings.data = sessionData.settings;
        }

        console.log("Session loaded successfully! Data:", sessionData);

        // Redraw the UI
        triggerDbUpdate("Loaded session file");
      } catch (error) {
        console.error("Invalid session file. Could not parse JSON.", error);
      }
    });

    // Read the file from the local disk
    reader.readAsText(file);

    // Reset the file input so you can load the same file twice if needed
    event.target.value = "";
  });

  // Listen for your custom event name
  document.addEventListener("db-updated", (event) => {
    console.log(`Database changed because: ${event.detail.action}`);

    renderTable("users", dataUsers);
    renderTable("settings", dataSettings);
  });

  // Initial browser render
  renderTable("users", dataUsers);
  renderTable("settings", dataSettings);

  function renderTable(tableName, dataDisplay) {
    const rows = alasql(`SELECT * FROM ${tableName}`);

    if (!rows || rows.length === 0) {
      dataDisplay.innerHTML = `<p>No data found in table: <strong>${tableName}</strong></p>`;
      return;
    }

    const columns = Object.keys(rows[0]);

    let tableHTML = `<table border="1" style="border-collapse: collapse; width: 100%; margin-top: 15px;">`;

    tableHTML += `<thead><tr>`;
    columns.forEach((col) => {
      tableHTML += `<th style="padding: 8px; background: #eee;">${col}</th>`;
    });
    tableHTML += `</tr></thead>`;

    tableHTML += `<tbody>`;
    rows.forEach((row) => {
      tableHTML += `<tr class="clickable-row" style="cursor: pointer;" data-table="${tableName}" data-id="${row.id}">`;
      columns.forEach((col) => {
        tableHTML += `<td style="padding: 8px;">${row[col]}</td>`;
      });
      tableHTML += `</tr>`;
    });
    tableHTML += `</tbody></table>`;

    dataDisplay.innerHTML = tableHTML;
  }

  document.addEventListener("click", (e) => {
    const clickedRow = e.target.closest(".clickable-row");
    if (!clickedRow) return;

    const tableName = clickedRow.dataset.table;
    const rowId = clickedRow.dataset.id;

    if (rowId === "undefined") {
      console.warn(
        "This row lacks an 'id' column. Editing requires a primary key.",
      );
      return;
    }

    const record = alasql(`SELECT * FROM ${tableName} WHERE id = ${rowId}`)[0];
    if (!record) return;

    const formInputs = document.querySelector("#form-inputs");
    const editForm = document.querySelector("#dynamic-edit-form");

    if (!formInputs || !editForm) return;

    formInputs.innerHTML = ""; // Clear out previous inputs

    editForm.dataset.table = tableName;
    editForm.dataset.id = rowId;

    Object.keys(record).forEach((key) => {
      const div = document.createElement("div");
      div.style.marginBottom = "10px";

      const isReadOnly = key === "id" ? "readonly" : "";
      const bgStyle = key === "id" ? "background: #e9ecef;" : "";

      div.innerHTML = `
        <label style="display: inline-block; width: 100px;"><strong>${key}:</strong></label>
        <input type="text" name="${key}" value="${record[key]}" ${isReadOnly} style="padding: 5px; width: 200px; ${bgStyle}" />
      `;
      formInputs.appendChild(div);
    });
  });

  const editForm = document.querySelector("#dynamic-edit-form");
  if (editForm) {
    editForm.addEventListener("submit", (e) => {
      e.preventDefault();

      const tableName = editForm.dataset.table;
      const rowId = editForm.dataset.id;

      if (!tableName || !rowId) return;

      const formData = new FormData(editForm);
      let setStatements = [];

      for (let [key, value] of formData.entries()) {
        if (key !== "id") {
          const escapedValue = value.replace(/'/g, "''");
          setStatements.push(`${key} = '${escapedValue}'`);
        }
      }

      alasql(
        `UPDATE ${tableName} SET ${setStatements.join(", ")} WHERE id = ${rowId}`,
      );

      triggerDbUpdate(`Updated record ${rowId} in ${tableName}`);

      document.querySelector("#form-inputs").innerHTML = "";
      editForm.removeAttribute("data-table");
      editForm.removeAttribute("data-id");
    });

    document.querySelector("#cancel-edit").addEventListener("click", () => {
      document.querySelector("#form-inputs").innerHTML = "";
      editForm.removeAttribute("data-table");
      editForm.removeAttribute("data-id");
    });
  }
})();
