"""
Load test: customers open a restaurant's phone menu, some place an order and follow its status.

    locust -f locustfile.py --host http://localhost:8080 -u 10 -r 2 -t 3m

Start the server with run_server_for_test.ps1 first (test data, no real database).
"""

import random

import gevent
from locust import HttpUser, between, task

RESTAURANTS = [f"loadtest-{n}" for n in range(1, 21)]   # made by make_test_data.py
ORDER_CHANCE = 1 / 3                                   # about 1 in 3 customers order


class Customer(HttpUser):
    wait_time = between(5, 15)   # "reading the menu" between visits

    def on_start(self):
        # Each user acts as its own phone: the server (TRUST_PROXY=1) reads this as the sender's address
        self.ip = "10.%d.%d.%d" % (random.randint(0, 255), random.randint(0, 255), random.randint(1, 254))
        self.client.headers["X-Forwarded-For"] = self.ip

    @task
    def visit_and_maybe_order(self):
        slug = random.choice(RESTAURANTS)

        # 1. Scan the QR code: the phone menu page, then the menu itself
        self.client.get(f"/{slug}", name="/<restaurant> (menu page)")
        with self.client.get(f"/api/published-menu?slug={slug}", name="/api/published-menu",
                             catch_response=True) as r:
            if r.status_code != 200 or not r.json().get("success"):
                r.failure(f"menu did not load: {r.status_code}")
                return
            categories = r.json()["data"]["menu"]["categories"]

        if random.random() > ORDER_CHANCE:
            return

        # 2. Order 1-3 random dishes
        items = []
        for _ in range(random.randint(1, 3)):
            c = random.randrange(len(categories))
            items.append({"c": c, "i": random.randrange(len(categories[c]["items"])), "qty": random.randint(1, 2)})
        order = {"slug": slug, "table": str(random.randint(1, 30)), "name": "Load test", "items": items}

        with self.client.post("/api/orders", json=order, name="/api/orders (place order)",
                              catch_response=True) as r:
            if r.status_code == 429:
                # The server's "too many orders" protection: expected under heavy load, not a crash
                r.success()
                self.environment.events.request.fire(
                    request_type="LIMIT", name="429 too many orders (rate limit)", response_time=0,
                    response_length=0, exception=None, context={})
                return
            if r.status_code != 200 or not r.json().get("success"):
                r.failure(f"order failed: {r.status_code} {r.text[:120]}")
                return
            order_id = r.json()["order"]["id"]

        # 3. "Track my order" screen: checks the status a few times
        for _ in range(3):
            gevent.sleep(5)
            self.client.get(f"/api/orders/{order_id}", name="/api/orders/<id> (track order)")
