<div align="center">
  
# Tasks Companion
### Your to-do list at a glance

**Two dedicated tab and sidebar views for your tasks.**

View and filter all the tasks in your vault in a dedicated editor tab or a sidebar panel, and improve the appearance of task metadata inside the editor. Built as a companion to the popular Tasks plugin.

![badge](https://shieldcn.dev/badge/release-v0.0.10.svg?split=true&color=0088ff&labelColor=8e8e93&valueColor=f2f2f7&labelTextColor=48484a) [![badge](https://shieldcn.dev/badge/obsidian-≤1.5.0.svg?split=true&logo=obsidian&logoColor=8b5cf6&color=8b5cf6&labelColor=8e8e93&valueColor=f2f2f7&labelTextColor=48484a)](https://obsidian.md) [![badge](https://shieldcn.dev/github/kandacesiobhanwalker/obsidian-tasks-companion/license.svg?split=true&color=0088ff&labelColor=8e8e93&valueColor=f2f2f7&labelTextColor=48484a)](https://github.com/kandacesiobhanwalker/obsidian-tasks-companion) 

</div>

Displays Tasks emoji dates as theme-aware pills with Lucide icons and dates. Supports due, scheduled, start, created, completed and cancelled dates. Dates remain unchanged in the saved Markdown.

In Live Preview, putting the caret in a date or selecting it reveals its original syntax. Source mode stays unchanged. Reading view and Tasks query results receive the same date pills. Invalid dates and dates inside code or links are left alone.

Install the tasks-companion folder into your vault's .obsidian/plugins folder, then enable Tasks Companion under Settings → Community plugins. If already installed and enabled while Obsidian was running, reload Obsidian to load it.

Appearance follows your theme's tag variables. Optional CSS can override --tvm-pill-background and --tvm-pill-color on .tvm-date-pill. Dates use the fixed English format MMMM DD YYYY. Only date emojis are replaced; priority and recurrence symbols are unchanged.

Hide task IDs is on by default under Settings → Tasks Companion. It hides inline IDs in Live Preview, Reading view and task query results. IDs are visible in Source mode and when the Live Preview caret or selection touches the ID.

Use the list-checks ribbon icon or **Tasks Companion: Open Tasks tab** in the command palette. It opens in the main editor with views on the left and tasks on the right. In a docked sidebar, use the Task views button to open the view picker. Use the bottom controls to search the current list or sort it by date, task name, source note or priority. The tab includes Today, Upcoming, Open, In Progress, Questions, Done and This Note. Today includes overdue tasks and undated open tasks from the current note. Date-based views use a due date if present, followed by scheduled and start dates.

Under **Settings → Tasks Companion**, add views by folder path or exact checkbox symbol (for example, `[R]` or `[ ]`). Folder views include descendants. Excluded folder paths apply to every sidebar view. Use the switches to show or hide views and the arrow buttons to reorder them.

Checkboxes use the vault's Reading view styles, including custom status styling. Clicking a checkbox updates the source using the Tasks plugin's toggle command when available. The filename button opens the source note. Inline tags are rendered as Markdown tags so Pretty Properties can apply its configured colours. Date pills use Tasks' emoji date format.

## Changelog
v0.0.4: Bridge the strikethrough across Lucide icons on completed tasks in Live Preview and rendered tasks. Respects Baseline’s option to disable completed-task strikethrough.

v0.0.3: Renamed to Tasks Companion (existing internal ID retained for seamless upgrades). Due dates today are red and bold; days 1–3 orange and bold; days 4–7 yellow and bold; later dates through one calendar month green and normal weight. Other dates use the theme colour and normal weight. Urgency colours use matching text/icons with a soft 10% background, consistent with native tags. Uses local calendar dates, clamps month ends and refreshes within 30 seconds after midnight or waking the app.

v0.0.2: Date pills use native tag padding and font weight, with inline text layout for matching baselines and height.

---

## License
(GPL 3.0)[LICENSE]
