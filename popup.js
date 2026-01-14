document.addEventListener('DOMContentLoaded', () => {
    const scanBtn = document.getElementById('scan-btn');
    const resultsArea = document.getElementById('results-area');
    const duplicateList = document.getElementById('duplicate-list');
    const deleteBtn = document.getElementById('delete-btn');
    const loading = document.getElementById('loading');
    const emptyState = document.getElementById('empty-state');
    const countDisplay = document.getElementById('count-display');
    const selectedCountSpan = document.getElementById('selected-count');
    const selectAllBtn = document.getElementById('select-all-btn');
    const deselectAllBtn = document.getElementById('deselect-all-btn');

    let duplicates = [];
    let selectedIds = new Set();

    scanBtn.addEventListener('click', startScan);
    deleteBtn.addEventListener('click', deleteSelected);
    selectAllBtn.addEventListener('click', () => toggleAll(true));
    deselectAllBtn.addEventListener('click', () => toggleAll(false));

    async function startScan() {
        scanBtn.classList.add('hidden');
        resultsArea.classList.add('hidden');
        emptyState.classList.add('hidden');
        loading.classList.remove('hidden');

        try {
            const tree = await chrome.bookmarks.getTree();
            duplicates = findDuplicates(tree);
            renderResults();
        } catch (error) {
            console.error("Error scanning bookmarks:", error);
            alert("Failed to scan bookmarks. Please try again.");
            scanBtn.classList.remove('hidden');
        } finally {
            loading.classList.add('hidden');
        }
    }

    function findDuplicates(tree) {
        const urlMap = new Map();
        const duplicateGroups = [];

        function traverse(nodes, path = []) {
            for (const node of nodes) {
                if (node.url) {
                    // It's a bookmark
                    if (urlMap.has(node.url)) {
                        urlMap.get(node.url).push({ ...node, path: path.join(' > ') });
                    } else {
                        urlMap.set(node.url, [{ ...node, path: path.join(' > ') }]);
                    }
                } else if (node.children) {
                    // It's a folder
                    traverse(node.children, [...path, node.title]);
                }
            }
        }

        traverse(tree);

        // Filter only URLs with more than one bookmark
        for (const [url, nodes] of urlMap) {
            if (nodes.length > 1) {
                // We keep the first one (oldest usually, or first found) and mark others as duplicates
                // Or we can just show all of them and let user decide.
                // Let's show all of them grouped.
                duplicateGroups.push({ url, nodes });
            }
        }

        return duplicateGroups;
    }

    function renderResults() {
        duplicateList.innerHTML = '';
        selectedIds.clear();
        updateDeleteButton();

        if (duplicates.length === 0) {
            emptyState.classList.remove('hidden');
            scanBtn.classList.remove('hidden');
            scanBtn.textContent = "Scan Again";
            return;
        }

        let totalDuplicates = 0;

        duplicates.forEach(group => {
            // For each group, we want to pre-select all EXCEPT the first one (keep one safe)
            // Sort by dateAdded if possible to keep oldest? Chrome bookmarks have dateAdded.
            // Let's sort by dateAdded ascending (oldest first).
            group.nodes.sort((a, b) => (a.dateAdded || 0) - (b.dateAdded || 0));

            group.nodes.forEach((node, index) => {
                const isDuplicate = index > 0; // First one is "original", others are duplicates
                if (isDuplicate) {
                    totalDuplicates++;
                    selectedIds.add(node.id); // Auto-select duplicates
                }

                const li = document.createElement('li');
                li.className = 'duplicate-item';
                
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = isDuplicate;
                checkbox.dataset.id = node.id;
                checkbox.addEventListener('change', (e) => {
                    if (e.target.checked) {
                        selectedIds.add(node.id);
                    } else {
                        selectedIds.delete(node.id);
                    }
                    updateDeleteButton();
                });

                const details = document.createElement('div');
                details.className = 'item-details';
                
                const title = document.createElement('div');
                title.className = 'item-title';
                title.textContent = node.title || 'Untitled';
                
                const url = document.createElement('div');
                url.className = 'item-url';
                url.textContent = node.url;

                const path = document.createElement('div');
                path.className = 'item-path';
                path.textContent = node.path || 'Root';

                details.appendChild(title);
                details.appendChild(url);
                details.appendChild(path);

                const checkWrapper = document.createElement('div');
                checkWrapper.className = 'checkbox-wrapper';
                checkWrapper.appendChild(checkbox);

                li.appendChild(checkWrapper);
                li.appendChild(details);
                duplicateList.appendChild(li);
            });
        });

        countDisplay.textContent = `${totalDuplicates} Duplicates Found`;
        resultsArea.classList.remove('hidden');
        scanBtn.classList.remove('hidden');
        scanBtn.textContent = "Scan Again";
        updateDeleteButton();
    }

    function updateDeleteButton() {
        const count = selectedIds.size;
        selectedCountSpan.textContent = count;
        deleteBtn.disabled = count === 0;
    }

    function toggleAll(select) {
        const checkboxes = duplicateList.querySelectorAll('input[type="checkbox"]');
        checkboxes.forEach(cb => {
            cb.checked = select;
            if (select) {
                selectedIds.add(cb.dataset.id);
            } else {
                selectedIds.delete(cb.dataset.id);
            }
        });
        updateDeleteButton();
    }

    async function deleteSelected() {
        if (!confirm(`Are you sure you want to delete ${selectedIds.size} bookmarks?`)) return;

        deleteBtn.disabled = true;
        deleteBtn.textContent = "Deleting...";

        const idsToRemove = Array.from(selectedIds);
        let deletedCount = 0;

        for (const id of idsToRemove) {
            try {
                await chrome.bookmarks.remove(id);
                deletedCount++;
            } catch (err) {
                console.error(`Failed to delete bookmark ${id}:`, err);
            }
        }

        // Re-scan to refresh list
        await startScan();
        deleteBtn.textContent = "Delete Selected";
    }
});
