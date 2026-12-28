# Load test: customers viewing menus and ordering

Acts out customers who open a restaurant's phone menu. About 1 in 3 of them place an order and then follow its status.
It runs against the server on your own computer, with test restaurants only.
The real database and the real `data/state.json` are never used.

## One-time setup
```
"C:\Users\vises\AppData\Local\Programs\Python\Python314\python.exe" -m pip install locust
```

## Run it
1. **Terminal 1: start the server (test mode)**
   ```
   powershell -ExecutionPolicy Bypass -File loadtest\run_server_for_test.ps1
   ```
   The `Storage:` line must say `local file storage (...loadtest\data\state.json)`.
   If it says MongoDB, press Ctrl+C right away.

2. **Terminal 2: run the test** (10 users, 2 new per second, 3 minutes)
   ```
   cd loadtest
   python -m locust -f locustfile.py --host http://localhost:8080 -u 10 -r 2 -t 3m --headless --csv results/run10 --html results/run10.html
   ```
   To watch live charts instead, leave out `--headless ... --html ...` and open http://localhost:8089.

3. Open `loadtest/results/run10.html` in a browser to see the report.

## More users
Change `-u` (number of users) and `-r` (new users per second), for example `-u 100 -r 10`.

## What the results mean
- **# Requests / RPS**: how many requests were made, and how many per second.
- **Median / 95%ile (ms)**: typical response time, and the time that 95% of requests were faster than.
- **# Fails**: requests that went wrong. This should be 0.
- **LIMIT 429 too many orders**: the server's own protection, which allows 60 orders a minute per restaurant. This is expected under heavy load and is not a crash.

## Caveats
On your PC the server saves to a JSON file, and it rewrites the whole file on every order.
The live site uses MongoDB on Render's small free plan.
So these numbers are a rough guide, not exact production numbers.
