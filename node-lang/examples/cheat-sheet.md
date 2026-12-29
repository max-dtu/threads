# SQL & Shell Cheat Sheet

A compact study sheet written in **The Node Language v1.1** with aligned tables, cloze blanks, diagrams, and copy-ready snippets.

## Key Concepts

| Pattern | When to Use | Time |
| :--- | :---: | ---: |
| `GROUP BY` | Aggregate rows per category | $O(n)$ |
| `INNER JOIN` | Keep matching keys in both tables | $O(n \log n)$ |
| `LEFT JOIN` | Keep all left rows + matches | $O(n \log n)$ |

Use ==`EXPLAIN ANALYZE`== before optimizing, and remember that `WHERE` filters {{before}} aggregation while `HAVING` filters {{after}} aggregation.

## Query Flow

```mermaid
flowchart LR
  A[FROM / JOIN] --> B[WHERE]
  B --> C[GROUP BY]
  C --> D[HAVING]
  D --> E[ORDER BY / LIMIT]
```

## Snippets

```sql
-- Top 5 departments by average score
SELECT dept, ROUND(AVG(score), 2) AS avg_score
FROM students
WHERE active = TRUE
GROUP BY dept
HAVING COUNT(*) >= 10
ORDER BY avg_score DESC
LIMIT 5;
```

```bash
# Quick log check
grep -i "error" app.log | tail -n 20
```

- [ ] Practice writing a `LEFT JOIN` with `IS NULL`
- [ ] Spot the difference between `WHERE` and `HAVING`
