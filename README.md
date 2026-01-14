# ERD Creator & Visualizer

A powerful, lightweight, and interactive web-based tool to design and visualize Entity-Relationship Diagrams (ERD) using a simple, human-readable text syntax.

## 🚀 Key Features

- **Instant Text-to-Diagram**: Define your tables and relationships in simple text and watch them render in real-time.
- **Smart Auto-Layout**: Utilizes the **Longest Path Layering** algorithm to automatically arrange tables in logical columns.
- **Advanced Intelligent Routing**:
    - **Line Bundling (Shared Paths)**: Multiple connections to the same table or column are "bundled" into a single vertical trunk, drastically reducing visual noise and creating a clean, professional look.
    - **Obstacle Avoidance & Detours**: A segment-based collision detector ensures lines never cross over table content. If an obstruction is detected, the line automatically routes a "detour" around it.
    - **Smart Adjust Alignment**: Tables have the intelligence to "push" each other vertically to make room for long-distance straight-line relationships between other tables.
- **Interactive Workspace**:
    - **Draggable Tables**: Freely move table cards; connections update in real-time.
    - **Pan & Zoom**: Seamlessly navigate large schemas with mouse-drag panning and Ctrl+Scroll zooming.
    - **Center & Fit**: Quickly focus on the middle of your diagram or fit the entire schema to your screen.
- **High-Quality Export**: Powered by `html2canvas`, export your entire diagram as a high-resolution PNG image.

---

## 🧠 ERD Engine Logic & Techniques

This project implements several advanced visualization techniques to achieve a professional "blueprint" aesthetic:

### 1. Hierarchical Layering (Longest Path)
We use a DAG (Directed Acyclic Graph) layering approach. Tables are ranked based on their maximum distance from "root" tables (those with no predecessors). This ensures a logical flow from left to right.

### 2. Collision-Aware Dynamic Layout
The layout engine performs multiple passes to optimize placement:
- **First Pass**: Tables are placed in columns with a staggered "zigzag" pattern to create natural lanes for lines.
- **Smart Adjust Pass**: The engine identifies "spanning" relationships (those crossing multiple columns). If a table in the middle would block a potential straight line, it is **proactively shifted vertically** to clear the path.

### 3. Obstacle-Aware Orthogonal Routing
Connection lines don't just follow coordinates; they "see" the obstacles:
- **Segmented Collision Check**: Before drawing, the router checks if the planned horizontal segments intersect the bounding box of any table.
- **Dynamic Detouring**: If a collision is imminent, the router calculates an alternative `detourY` to safely bypass the table content while maintaining 90-degree integrity.

### 4. Visual Bundling Aesthetics
Unlike simple "point-to-point" routers that create a messy web, our system implements **Bundling**. Connections targeting the same area converge at a specific `breakX` coordinate. This mimics hand-drawn architecture diagrams where shared vertical spines are used to simplify complex networks.

---

## 📝 Schema Syntax Guide

### 1. Defining Tables
```text
User [icon: users, color: #FFCAD4] {
  id uuid
  username string
  email string
}
```
- **Styling**: `[icon: lucideIconName, color: #hex]` (optional).
- **Columns**: `column_name data_type`.

### 2. Defining Relationships
```text
// Format: Table.Column(sourceLabel) > Table.Column(targetLabel)
User.id(1) > Post.user_id(m)
```
- **Labels**: `(1)` and `(m)` are optional.

---

## 🛠️ Usage

1. Open `index.html` in any modern web browser.
2. Type or paste your schema in the left panel.
3. Click **Render Diagram**.
4. Use **Download** to save your diagram as a PNG.

## 📦 Dependencies

- **Fonts**: [Outfit](https://fonts.google.com/specimen/Outfit).
- **Icons**: [Lucide Icons](https://lucide.dev/).
- **Exporting**: [html2canvas](https://html2canvas.hertzen.com/).

---

*Focusing on clarity, aesthetics, and intelligent design.*
