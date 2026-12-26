SELECT text, SUM(count) AS seen FROM misses
WHERE day >= date('now', '-6 days')
GROUP BY text HAVING seen >= 5 ORDER BY seen DESC LIMIT 100;
