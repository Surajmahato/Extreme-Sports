# Extreme Sports - secure multipage website prototype
Module 2196 Dynamic Web Development (University College Birmingham). All products, prices and illustrations are fictional/original.

## Run
Requires Node.js 18 or later. No npm install is needed (no third-party dependencies).

    node server.js            # http://localhost:3000   (set PORT=3100 to change)
    HTTPS=1 node server.js    # only behind a TLS-terminating proxy: adds HSTS and the Secure cookie flag

## Structure
- server.js - static server + JSON API (CSRF token, contact, register, login, logout), security headers, rate limiting, scrypt hashing, security log
- public/ - 10 pages (index, shop, boards, product, basket, account, contact, about, delivery, privacy) + 404, css/, js/, images/
- data/ - created at runtime (users.json, messages.json, security.log); outside the web root
- tests/ - run_tests.js (needs Playwright) and the stored results of test runs 1 to 3

## Run the tests
    PORT=3100 node server.js &
    node tests/run_tests.js myrun http://localhost:3100
