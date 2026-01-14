document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('schema-input');
    const renderBtn = document.getElementById('render-btn');

    // Default example if empty
    if (!input.value.trim()) {
        input.value = `User [icon: users, color: #FFCAD4] {
id uuid
username string
email string
}

Post [icon: file-text, color: #B8E0D2] {
id uuid
id_user uuid
title string
content text
status enum // draft, published, archived
}

Comment [icon: message-circle] {
id uuid
id_post uuid
id_user uuid
message text
}

// relation
User.id(1) > Post.id_user(m)
User.id(1) > Comment.id_user(m)
Post.id(1) > Comment.id_post(m)`;
    }

    // State for dragged item (table cards)
    let isDragging = false;
    let currentDragItem = null;

    // State for panning canvas
    let isPanning = false;
    let panStartX = 0;
    let panStartY = 0;
    let panOffsetX = 0;
    let panOffsetY = 0;

    // Zoom State
    let currentScale = 1;

    const zoomLayer = document.getElementById('zoom-layer');
    const canvasContainer = document.getElementById('canvas-container');

    // Controls
    const fitBtn = document.getElementById('fit-btn');
    const centerBtn = document.getElementById('center-btn');
    const downloadBtn = document.getElementById('download-btn');

    fitBtn.addEventListener('click', autoFit);
    centerBtn.addEventListener('click', centerView);

    // --- SIDEBAR RESIZER ---
    const resizer = document.getElementById('sidebar-resizer');
    const sidebar = document.querySelector('.sidebar');
    let isResizing = false;

    resizer.addEventListener('mousedown', (e) => {
        isResizing = true;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none'; // Prevent text selection
    });

    window.addEventListener('mousemove', (e) => {
        if (!isResizing) return;

        let newWidth = e.clientX;
        // Apply constraints
        if (newWidth < 250) newWidth = 250;
        if (newWidth > 800) newWidth = 800;

        sidebar.style.width = `${newWidth}px`;
    });

    window.addEventListener('mouseup', () => {
        if (isResizing) {
            isResizing = false;
            document.body.style.cursor = 'default';
            document.body.style.userSelect = 'auto';
        }
    });

    downloadBtn.addEventListener('click', async () => {
        // Calculate actual content bounds from DOM elements
        const cards = document.querySelectorAll('.table-card');
        if (cards.length === 0) return;

        // Temporarily reset zoom to 1 for accurate measurement
        const originalTransform = zoomLayer.style.transform;
        zoomLayer.style.transform = 'none';

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        cards.forEach(card => {
            const x = parseFloat(card.style.left);
            const y = parseFloat(card.style.top);
            const w = card.offsetWidth;
            const h = card.offsetHeight;

            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x + w > maxX) maxX = x + w;
            if (y + h > maxY) maxY = y + h;
        });

        const padding = 60;
        const contentWidth = maxX - minX + padding * 2;
        const contentHeight = maxY - minY + padding * 2;

        // Create temporary container for capture
        const tempContainer = document.createElement('div');
        tempContainer.id = 'temp-capture-container';
        // Hide it but keep it in DOM for html2canvas
        tempContainer.style.cssText = `
            position: fixed;
            top: 0;
            left: -10000px; 
            width: ${contentWidth}px;
            height: ${contentHeight}px;
            background-color: #f8fafc;
            overflow: visible;
        `;

        // Clone the content area
        const clonedContent = zoomLayer.cloneNode(true);
        clonedContent.style.transform = `translate(${-minX + padding}px, ${-minY + padding}px) scale(1)`;
        clonedContent.style.position = 'absolute';
        clonedContent.style.top = '0';
        clonedContent.style.left = '0';
        clonedContent.style.width = '10000px'; // Ensure enough space for SVG
        clonedContent.style.height = '10000px';

        tempContainer.appendChild(clonedContent);
        document.body.appendChild(tempContainer);

        // SVG needs a fresh render in the clone because IDs/refs might be weird
        // (Actually html2canvas usually handles SVG ok if it's already rendered)

        // Give it a tiny moment to settle
        try {
            const canvas = await html2canvas(tempContainer, {
                backgroundColor: '#f8fafc',
                width: contentWidth,
                height: contentHeight,
                scale: 1.5, // 1.5x for good quality without huge file size
                useCORS: true,
                allowTaint: true,
                logging: false,
                windowWidth: contentWidth,
                windowHeight: contentHeight
            });

            const link = document.createElement('a');
            link.download = 'ERD-Visualizer.png';
            link.href = canvas.toDataURL('image/png');
            link.click();
        } finally {
            document.body.removeChild(tempContainer);
            zoomLayer.style.transform = originalTransform;
        }
    });

    // Schema Parsing & Rendering
    renderBtn.addEventListener('click', () => {
        const schema = input.value;
        const data = parseSchema(schema);
        renderTables(data.tables, data.relations);
        requestAnimationFrame(() => {
            drawConnections(data);
            autoFit();
        });
    });

    function centerView() {
        const tables = document.querySelectorAll('.table-card');
        if (tables.length === 0) return;

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        tables.forEach(card => {
            const x = parseInt(card.style.left, 10);
            const y = parseInt(card.style.top, 10);
            const w = card.offsetWidth;
            const h = card.offsetHeight;

            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x + w > maxX) maxX = x + w;
            if (y + h > maxY) maxY = y + h;
        });

        const contentCenterX = (minX + maxX) / 2;
        const contentCenterY = (minY + maxY) / 2;

        const containerW = canvasContainer.clientWidth;
        const containerH = canvasContainer.clientHeight;

        panOffsetX = (containerW / 2) - (contentCenterX * currentScale);
        panOffsetY = (containerH / 2) - (contentCenterY * currentScale);
        applyTransform();
    }

    function autoFit() {
        const tables = document.querySelectorAll('.table-card');
        if (tables.length === 0) return;

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        tables.forEach(card => {
            const x = parseInt(card.style.left, 10);
            const y = parseInt(card.style.top, 10);
            const w = card.offsetWidth;
            const h = card.offsetHeight;

            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x + w > maxX) maxX = x + w;
            if (y + h > maxY) maxY = y + h;
        });

        const padding = 50;
        const width = maxX - minX + padding * 2;
        const height = maxY - minY + padding * 2;

        const containerW = canvasContainer.clientWidth;
        const containerH = canvasContainer.clientHeight;

        const scaleX = containerW / width;
        const scaleY = containerH / height;

        let scale = Math.min(scaleX, scaleY);
        if (scale > 1) scale = 1;

        currentScale = scale;
        panOffsetX = 0;
        panOffsetY = 0;
        applyTransform();
    }

    function applyTransform() {
        zoomLayer.style.transform = `translate(${panOffsetX}px, ${panOffsetY}px) scale(${currentScale})`;
        zoomLayer.style.transformOrigin = `0 0`;
    }

    // Initial render
    setTimeout(() => renderBtn.click(), 100);

    // --- PANNING (Middle Mouse or Shift+Left Click on canvas) ---
    canvasContainer.addEventListener('mousedown', (e) => {
        // Start pan if clicking on canvas background (not on a table)
        if (e.target === canvasContainer || e.target.id === 'diagram-area' || e.target.id === 'zoom-layer') {
            isPanning = true;
            panStartX = e.clientX - panOffsetX;
            panStartY = e.clientY - panOffsetY;
            canvasContainer.style.cursor = 'grabbing';
        }
    });

    // --- WHEEL ZOOM (Ctrl + Scroll) ---
    canvasContainer.addEventListener('wheel', (e) => {
        if (e.ctrlKey) {
            e.preventDefault();

            const zoomFactor = 0.1;
            const delta = e.deltaY > 0 ? -zoomFactor : zoomFactor;
            const newScale = Math.max(0.1, Math.min(3, currentScale + delta));

            // Zoom toward mouse position
            const rect = canvasContainer.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;

            // Adjust pan offset to zoom toward mouse
            panOffsetX = mouseX - (mouseX - panOffsetX) * (newScale / currentScale);
            panOffsetY = mouseY - (mouseY - panOffsetY) * (newScale / currentScale);

            currentScale = newScale;
            applyTransform();
        }
    }, { passive: false });

    window.addEventListener('mousemove', (e) => {
        // Canvas Panning
        if (isPanning) {
            panOffsetX = e.clientX - panStartX;
            panOffsetY = e.clientY - panStartY;
            applyTransform();
            return; // Don't process table drag if panning
        }

        // Table Card Dragging
        if (!isDragging || !currentDragItem) return;

        e.preventDefault();

        const deltaX = e.movementX / currentScale;
        const deltaY = e.movementY / currentScale;

        const currentLeft = parseFloat(currentDragItem.style.left) || 0;
        const currentTop = parseFloat(currentDragItem.style.top) || 0;

        currentDragItem.style.left = `${currentLeft + deltaX}px`;
        currentDragItem.style.top = `${currentTop + deltaY}px`;

        const data = parseSchema(input.value);
        drawConnections(data);
    });

    window.addEventListener('mouseup', () => {
        isDragging = false;
        currentDragItem = null;
        isPanning = false;
        canvasContainer.style.cursor = 'default';
    });

    // Setup drag handling on Card Headers
    function setupDraggable(card) {
        const header = card.querySelector('.table-header');
        header.addEventListener('mousedown', (e) => {
            e.stopPropagation(); // Prevent canvas pan
            isDragging = true;
            currentDragItem = card;

            document.querySelectorAll('.table-card').forEach(c => c.style.zIndex = '1');
            card.style.zIndex = '100';
        });
    }

    /**
     * Parses the text input into an array of Table objects AND explicit relations.
     * NEW FORMAT:
     * TableName [icon: iconName, color: colorValue] {
     * col type // comment (ignored)
     * }
     * 
     * // relation
     * Table.col(label) > Table.col(label)
     */
    function parseSchema(text) {
        const tables = [];
        const relations = [];

        // Split by // relation marker
        const parts = text.split(/\/\/\s*relation/i);
        const tablePart = parts[0] || '';
        const relationPart = parts[1] || '';

        // --- Parse Tables with Bracket Syntax ---
        const tableRegex = /(\w+)\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/g;
        let match;
        while ((match = tableRegex.exec(tablePart)) !== null) {
            const tableName = match[1].trim();
            const optionsRaw = match[2] ? match[2].trim() : '';
            const columnsRaw = match[3].trim();
            const columns = [];

            // Parse options
            let icon = null;
            let color = null;
            if (optionsRaw) {
                const iconMatch = optionsRaw.match(/icon:\s*([^,\]]+)/i);
                if (iconMatch) icon = iconMatch[1].trim();

                const colorMatch = optionsRaw.match(/color:\s*([^,\]]+)/i);
                if (colorMatch) color = colorMatch[1].trim();
            }

            const lines = columnsRaw.split('\n');
            for (const line of lines) {
                let trimmedLine = line.trim();
                if (!trimmedLine) continue;

                // Strip // comments from the line
                const commentIndex = trimmedLine.indexOf('//');
                if (commentIndex !== -1) {
                    trimmedLine = trimmedLine.substring(0, commentIndex).trim();
                }
                if (!trimmedLine) continue;

                const colParts = trimmedLine.split(/\s+/);
                const name = colParts[0];
                const type = colParts[1] || '';
                columns.push({ name, type });
            }

            tables.push({ name: tableName, columns, icon, color });
        }

        // --- Parse Relations with Explicit Labels (optional) ---
        // Support both > and -> for backwards compatibility
        // Labels are optional: Table.col(label) > Table.col(label) OR Table.col > Table.col
        const relationLines = relationPart.trim().split('\n');
        for (const line of relationLines) {
            let trimmedLine = line.trim();
            if (!trimmedLine) continue;

            // Normalize: replace -> with > for parsing
            trimmedLine = trimmedLine.replace('->', '>');
            if (!trimmedLine.includes('>')) continue;

            const arrowParts = trimmedLine.split('>');
            if (arrowParts.length < 2) continue;

            const leftRaw = arrowParts[0].trim();
            const rightRaw = arrowParts[1].trim();

            // Regex for Table.col(label) - with label
            const withLabelRegex = /(\w+)\.(\w+)\(([^)]+)\)/;
            // Regex for Table.col - without label
            const withoutLabelRegex = /(\w+)\.(\w+)/;

            let fromTable, fromCol, fromLabel = null;
            let toTable, toCol, toLabel = null;

            // Try with label first
            const leftMatchLabel = leftRaw.match(withLabelRegex);
            if (leftMatchLabel) {
                fromTable = leftMatchLabel[1];
                fromCol = leftMatchLabel[2];
                fromLabel = leftMatchLabel[3];
            } else {
                const leftMatchNoLabel = leftRaw.match(withoutLabelRegex);
                if (leftMatchNoLabel) {
                    fromTable = leftMatchNoLabel[1];
                    fromCol = leftMatchNoLabel[2];
                }
            }

            const rightMatchLabel = rightRaw.match(withLabelRegex);
            if (rightMatchLabel) {
                toTable = rightMatchLabel[1];
                toCol = rightMatchLabel[2];
                toLabel = rightMatchLabel[3];
            } else {
                const rightMatchNoLabel = rightRaw.match(withoutLabelRegex);
                if (rightMatchNoLabel) {
                    toTable = rightMatchNoLabel[1];
                    toCol = rightMatchNoLabel[2];
                }
            }

            if (fromTable && fromCol && toTable && toCol) {
                relations.push({
                    fromTable,
                    fromCol,
                    fromLabel,
                    toTable,
                    toCol,
                    toLabel
                });
            }
        }

        return { tables, relations };
    }

    function renderTables(tables, relations = []) {
        const diagramArea = document.getElementById('diagram-area');
        diagramArea.innerHTML = '';

        const startX = 100;
        const startY = 100;
        const gapX = 500; // Increased horizontal gap
        const gapY = 280; // Increased vertical gap

        const tableByName = {};
        tables.forEach(t => tableByName[t.name] = t);

        // Calculate ranks (Longest Path Layering)
        const ranks = {};
        tables.forEach(t => ranks[t.name] = 0);

        // Iterate to find the maximum distance from root for each table
        // We do this up to tables.length times to handle long chains
        for (let i = 0; i < tables.length; i++) {
            let changed = false;
            relations.forEach(rel => {
                const u = rel.fromTable;
                const v = rel.toTable;
                if (ranks[u] !== undefined && ranks[v] !== undefined) {
                    // Target v must be at least rank[u] + 1
                    if (ranks[v] < ranks[u] + 1) {
                        ranks[v] = ranks[u] + 1;
                        changed = true;
                    }
                }
            });
            if (!changed) break;
        }

        // Adjust remaining tables that might not be connected or are roots
        // Actually, simple iterative layering handles this well for DAGs.

        // Group into columns
        const columns = [];
        tables.forEach(table => {
            const r = ranks[table.name];
            if (!columns[r]) columns[r] = [];
            columns[r].push(table);
        });

        // 1. First Pass: Create all cards and add to DOM to get heights
        const cardItems = [];
        tables.forEach(table => {
            const card = createTableCard(table);
            diagramArea.appendChild(card);
            cardItems.push({ table, card });
            setupDraggable(card);
        });

        // 2. Second Pass: Position them by rank with Lane-Aware Smart Alignment
        columns.forEach((colTables, colIndex) => {
            // Corridor-based zigzag: Even columns (0, 2) are Low, Odd (1) are High
            const laneBaseY = (colIndex % 2 === 0) ? 450 : 100;
            let nextAvailableY = laneBaseY;

            colTables.forEach(table => {
                const item = cardItems.find(ci => ci.table.name === table.name);
                if (!item) return;

                // TRY TO ALIGN: Look for relations to previous columns
                let targetY = null;
                const parentRel = relations.find(r =>
                    r.toTable === table.name &&
                    ranks[r.fromTable] < colIndex
                );

                if (parentRel) {
                    const parentItem = cardItems.find(ci => ci.table.name === parentRel.fromTable);
                    if (parentItem && parentItem.card.style.top) {
                        const py = parseFloat(parentItem.card.style.top);
                        const pRow = parentItem.table.columns.findIndex(c => c.name === parentRel.fromCol);
                        const tRow = item.table.columns.findIndex(c => c.name === parentRel.toCol);
                        const alignmentY = py + (pRow * 32) - (tRow * 32);
                        targetY = Math.max(nextAvailableY, alignmentY);
                    }
                }

                if (targetY === null) {
                    targetY = nextAvailableY;
                }

                item.card.style.left = `${startX + colIndex * gapX}px`;
                item.card.style.top = `${targetY}px`;

                const height = item.card.offsetHeight || (60 + table.columns.length * 32);
                nextAvailableY = targetY + height + gapY;
            });
        });

        // 3. Collision Pass: "Smart Adjust" - if a table blocks a potential straight line, shift it
        relations.forEach(rel => {
            const sRank = ranks[rel.fromTable];
            const tRank = ranks[rel.toTable];
            if (Math.abs(tRank - sRank) > 1) { // Spanning
                const sItem = cardItems.find(ci => ci.table.name === rel.fromTable);
                const tItem = cardItems.find(ci => ci.table.name === rel.toTable);
                if (sItem && tItem) {
                    const sy = parseFloat(sItem.card.style.top) + (sItem.table.columns.findIndex(c => c.name === rel.fromCol) * 32) + 40;
                    const ty = parseFloat(tItem.card.style.top) + (tItem.table.columns.findIndex(c => c.name === rel.toCol) * 32) + 40;

                    if (Math.abs(sy - ty) < 30) { // Straightish line
                        const lineY = (sy + ty) / 2;
                        const startR = Math.min(sRank, tRank);
                        const endR = Math.max(sRank, tRank);

                        for (let r = startR + 1; r < endR; r++) {
                            columns[r]?.forEach(midTab => {
                                const midItem = cardItems.find(ci => ci.table.name === midTab.name);
                                const my = parseFloat(midItem.card.style.top);
                                const mh = midItem.card.offsetHeight || (60 + midTab.columns.length * 32);
                                if (lineY > my - 10 && lineY < my + mh + 10) {
                                    // Collision! Push table away from lineY
                                    if (lineY < my + mh / 2) midItem.card.style.top = `${lineY + 40}px`;
                                    else midItem.card.style.top = `${lineY - mh - 40}px`;
                                }
                            });
                        }
                    }
                }
            }
        });

        // Finalize connections
        drawConnections({ tables, relations });

        // Initialize Lucide icons
        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }

        // DEFAULT VIEW: Center after render
        setTimeout(centerView, 200);
    }

    function createTableCard(table) {
        const card = document.createElement('div');
        card.className = 'table-card';
        card.id = `table-${table.name}`;
        card.dataset.tableName = table.name;

        // Header with Icon
        const header = document.createElement('div');
        header.className = 'table-header';

        let iconHtml = '';
        if (table.icon) {
            iconHtml = `<i data-lucide="${table.icon}" class="table-icon"></i>`;
        }
        header.innerHTML = `<span class="table-title">${table.name}</span>${iconHtml}`;
        card.appendChild(header);

        // Body with optional color
        const body = document.createElement('div');
        body.className = 'table-body';

        let typeColor = '#475569';
        if (table.color) {
            body.style.backgroundColor = table.color;
            body.style.borderRadius = '0 0 0.75rem 0.75rem';
            typeColor = darkenColor(table.color, 40);
        }

        table.columns.forEach(col => {
            const row = document.createElement('div');
            row.className = 'column-row';
            row.dataset.colName = col.name;

            if (col.name.toLowerCase() === 'id') row.classList.add('is-pk');

            row.innerHTML = `
                <span class="col-name">${col.name}</span>
                <span class="col-type" style="color: ${typeColor}">${col.type}</span>
            `;
            body.appendChild(row);
        });

        card.appendChild(body);
        return card;
    }

    // Helper: Darken a hex color by a percentage
    function darkenColor(hex, percent) {
        // Remove # if present
        hex = hex.replace('#', '');

        // Parse RGB
        let r = parseInt(hex.substring(0, 2), 16);
        let g = parseInt(hex.substring(2, 4), 16);
        let b = parseInt(hex.substring(4, 6), 16);

        // Darken
        r = Math.max(0, Math.floor(r * (1 - percent / 100)));
        g = Math.max(0, Math.floor(g * (1 - percent / 100)));
        b = Math.max(0, Math.floor(b * (1 - percent / 100)));

        // Convert back to hex
        return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }

    window.renderTables = null;
});


function drawConnections(data) {
    const { tables, relations } = data;

    const svg = document.getElementById('connections-layer');
    const diagramArea = document.getElementById('diagram-area');

    // Calculate bounds from all table cards to size SVG properly
    const cards = document.querySelectorAll('.table-card');
    let maxX = 2000, maxY = 2000;

    cards.forEach(card => {
        const x = parseFloat(card.style.left) + card.offsetWidth;
        const y = parseFloat(card.style.top) + card.offsetHeight;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
    });

    // Add padding for lines that extend beyond tables
    const svgWidth = maxX + 500;
    const svgHeight = maxY + 500;

    svg.style.width = svgWidth + 'px';
    svg.style.height = svgHeight + 'px';
    svg.setAttribute('viewBox', `0 0 ${svgWidth} ${svgHeight}`);

    svg.innerHTML = '';

    // Validate and Draw Relations
    if (relations && relations.length > 0) {
        relations.forEach((rel, index) => {
            const sourceTable = tables.find(t => t.name === rel.fromTable);
            const targetTable = tables.find(t => t.name === rel.toTable);

            if (!sourceTable || !targetTable) return;

            const sourceCol = sourceTable.columns.find(c => c.name === rel.fromCol);
            const targetCol = targetTable.columns.find(c => c.name === rel.toCol);

            if (!sourceCol || !targetCol) return;

            const startEl = document.querySelector(`#table-${sourceTable.name} .column-row[data-col-name="${sourceCol.name}"]`);
            const endEl = document.querySelector(`#table-${targetTable.name} .column-row[data-col-name="${targetCol.name}"]`);

            if (startEl && endEl) {
                drawOrthogonalPath(svg, startEl, endEl, rel.fromLabel, rel.toLabel, index);
            }
        });
    }
    // Auto-inference REMOVED per user request. 
    // Relations must be explicit.
}

function drawOrthogonalPath(svg, startEl, endEl, startLabel, endLabel, index = 0) {
    function getPos(el) {
        const card = el.closest('.table-card');
        const cardX = parseFloat(card.style.left);
        const cardY = parseFloat(card.style.top);
        const elY = el.offsetTop + el.offsetHeight / 2;
        const cardW = card.offsetWidth;
        return { x_right: cardX + cardW, x_left: cardX, y: cardY + elY };
    }

    const p1 = getPos(startEl);
    const p2 = getPos(endEl);
    const sx1 = p1.x_right;
    const sy1 = p1.y;
    const sx2 = p2.x_left;
    const sy2 = p2.y;

    const r = 12; // Corner radius
    const tolerance = 25; // Tolerance for "straight" line detection

    // Cache table bounds for performance
    const cardBounds = Array.from(document.querySelectorAll('.table-card')).map(card => {
        const tx = parseFloat(card.style.left);
        const ty = parseFloat(card.style.top);
        return {
            x: tx, y: ty,
            w: card.offsetWidth || 280,
            h: card.offsetHeight || 180,
            id: card.id
        };
    });

    const isSegmentBlocked = (y, x1, x2, excludeIds = []) => {
        const xMin = Math.min(x1, x2);
        const xMax = Math.max(x1, x2);
        return cardBounds.some(b => {
            if (excludeIds.includes(b.id)) return false;
            return (y > b.y - 12 && y < b.y + b.h + 12) && (xMax > b.x && xMin < b.x + b.w);
        });
    };

    const sourceCardId = startEl.closest('.table-card').id;
    const targetCardId = endEl.closest('.table-card').id;
    const exclude = [sourceCardId, targetCardId];

    // Line bundling: remove laneOffset for vertical segments to make them shared
    const breakX = sx2 - 60;
    const laneOffset = (index % 10) * 8;
    let pathData = "";

    if (sx2 > sx1 + 40) {
        const avgY = (sy1 + sy2) / 2;
        const p1Blocked = isSegmentBlocked(sy1, sx1, breakX, exclude);
        const p2Blocked = isSegmentBlocked(sy2, breakX, sx2, exclude);

        if (Math.abs(sy2 - sy1) < tolerance && !isSegmentBlocked(avgY, sx1, sx2, exclude)) {
            pathData = `M ${sx1} ${avgY} L ${sx2} ${avgY}`;
        } else if (!p1Blocked && !p2Blocked) {
            const sign = sy2 > sy1 ? 1 : -1;
            pathData = `M ${sx1} ${sy1} L ${breakX - r} ${sy1} Q ${breakX} ${sy1} ${breakX} ${sy1 + sign * r} L ${breakX} ${sy2 - sign * r} Q ${breakX} ${sy2} ${breakX + r} ${sy2} L ${sx2} ${sy2}`;
        } else {
            // Detour required
            let detourY = sy1 - 180;
            if (isSegmentBlocked(detourY, sx1, breakX, exclude)) detourY = (sy1 + sy2) / 2 + 300;

            pathData = `M ${sx1} ${sy1} L ${sx1 + 20} ${sy1} L ${sx1 + 20} ${detourY} L ${breakX} ${detourY} L ${breakX} ${sy2} L ${sx2} ${sy2}`;
        }
    } else {
        const detourX = sx1 + 40;
        const detourX2 = p2.x_left - 40;
        const detourY = Math.min(sy1, sy2) - 150;
        pathData = `M ${sx1} ${sy1} L ${detourX} ${sy1} L ${detourX} ${detourY} L ${detourX2} ${detourY} L ${detourX2} ${sy2} L ${sx2} ${sy2}`;
    }

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathData);
    path.setAttribute("class", "connector");
    path.setAttribute("fill", "none");
    svg.appendChild(path);

    drawLabel(svg, sx1 + 5, sy1 - 8, startLabel);
    drawLabel(svg, sx2 - 15, sy2 - 8, endLabel);
}

function drawLabel(svg, x, y, text) {
    if (!text) return; // Don't draw if no label provided

    const textEl = document.createElementNS("http://www.w3.org/2000/svg", "text");
    textEl.setAttribute("x", x);
    textEl.setAttribute("y", y);
    textEl.textContent = text;
    textEl.setAttribute("fill", "#1e293b");
    textEl.setAttribute("font-size", "14px");
    textEl.setAttribute("font-weight", "bold");
    textEl.setAttribute("font-family", "Outfit, sans-serif");
    svg.appendChild(textEl);
}
