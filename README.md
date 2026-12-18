# Printogram Backend

REST API for **Printogram**, a 3D-model sharing and print-management platform built for a university 3D printing lab. Users share models and updates, comment and like, and book lab printers. Admins manage users, printers and access, and a print-queue simulation models how jobs move through the lab.

Frontend: [PrintogramFrontend](https://github.com/Fadymbt/PrintogramFrontend) (Angular)

[![Tests](https://github.com/Fadymbt/PrintogramBackend/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Fadymbt/PrintogramBackend/actions/workflows/tests.yml)

## Features

- **Authentication:** JWT login with Passport, bcrypt password hashing, and admin-only routes
- **Social feed:** status posts with likes and comments
- **Printer management:** admins add printers and grant users access to them
- **Print queue simulation:** jobs are queued per printer, started and finished with timestamps, and moved to the printer's history
- **File uploads:** G-code files and profile pictures are uploaded to the API, stored on disk under random names, and served back; G-code contents feed the frontend's 3D preview

## Architecture

```mermaid
flowchart LR
    UI[Angular frontend] -- REST + JWT --> API[Express API]
    API -- Mongoose --> DB[(MongoDB)]
    API -- multer --> FS[(uploads volume)]
```

## Tech stack

Node.js 24 · Express 5 · MongoDB 8 with Mongoose 9 · Passport (JWT) · bcrypt · Multer · Docker Compose

## My role

This was a university team project with two non-technical teammates. I designed and built the whole architecture: the API structure, the data models, authentication and authorization, and the deployment setup. I also led the team. My teammates added methods for the 3D printing lab simulation, following the structure and guidance I set.

## Getting started

You need Docker with the Compose plugin.

```bash
git clone https://github.com/Fadymbt/PrintogramBackend.git
cd PrintogramBackend
cp .env.example .env              # then set SECRET_KEY, e.g. with: openssl rand -hex 64
docker compose up --build -d
docker compose exec api node seed.js admin admin@example.com 'choose-a-password'
```

The API runs at `http://localhost:3000` and MongoDB runs in its own container. `seed.js` creates the first admin account, because registering new users requires an admin.

On an empty database the API also creates 5 printers (`Printer 1` to `Printer 5`) so there is something to test with. They are only added when there are no printers at all, so printers you delete stay deleted.

Log in to get a token:

```bash
curl -X POST localhost:3000/user/login \
  -H "Content-Type: application/json" \
  -d '{"user_name":"admin","password":"choose-a-password"}'
```

Send it as `Authorization: Bearer <token>` on every other request.

To develop without Docker, run `npm install`, then `npm run dev` (auto-restarts with `node --watch`). This needs a MongoDB instance set in `MONGO_DB_URL`.

## Running the tests

```bash
npm test               # 63 API tests against an in-memory MongoDB
npm run test:coverage  # same, with a coverage report
```

With Docker instead of a local Node install:

```bash
docker run --rm -v "$PWD":/app -w /app node:24 npm test
```

## Configuration

| Variable | Description | Example |
| --- | --- | --- |
| `SECRET_KEY` | Secret used to sign JWTs | output of `openssl rand -hex 64` |
| `EXPIRES_IN` | Token lifetime | `24h` |
| `MONGO_DB_URL` | MongoDB connection string (Docker Compose sets this for you) | `mongodb://localhost:27017/printogram` |
| `PORT` | HTTP port, optional | `3000` |

## API

All routes except `POST /user/login` need a valid token. Routes marked **admin** also need an admin account.

### Users: `/user`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/login` | public | Log in and receive a JWT |
| POST | `/register` | admin | Create a user |
| GET | `/getUsers` | admin | List all users |
| POST | `/deleteUser` | admin | Delete a user and their data |
| PUT | `/changePassword` | user | Change your own password |
| PUT | `/updateUserProfilePicture` | user | Upload your profile picture (multipart field `picture`, png or jpeg, max 5 MB) |
| PUT | `/updateUserFirstName` | admin | Update a user's first name |
| PUT | `/updateUserLastName` | admin | Update a user's last name |
| PUT | `/updateUserEmail` | admin | Update a user's email |
| PUT | `/updateUserAccessRights` | admin | Grant or revoke admin rights |

### Statuses: `/status`

| Method | Path | Description |
| --- | --- | --- |
| POST | `/addStatus` | Post a status |
| GET | `/getAllStatuses` | Feed of all statuses, newest first |
| GET | `/getUserStatuses` | Your own statuses |
| POST | `/deleteStatus` | Delete a status |
| POST | `/likeStatus` | Like a status |
| POST | `/dislikeStatus` | Remove your like |

### Comments: `/comment`

| Method | Path | Description |
| --- | --- | --- |
| POST | `/addComment` | Comment on a status |
| POST | `/deleteComment` | Delete a comment |
| GET | `/getStatusComments/:status_id` | Comments on a status, oldest first |

### Files: `/file`

| Method | Path | Description |
| --- | --- | --- |
| POST | `/upload` | Upload a `.gcode` file (multipart field `file`, max 50 MB) |
| GET | `/getFiles` | List files |
| POST | `/getFileAsString` | Return a G-code file's contents for the 3D preview |
| POST | `/deleteFile` | Delete a file |

### Printers and prints: `/printer`

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/addPrinter` | admin | Add a printer |
| POST | `/deletePrinter` | admin | Remove a printer |
| POST | `/addUserToPrinter` | admin | Give a user access to a printer |
| POST | `/removeUserFromPrinter` | admin | Revoke a user's access |
| GET | `/getPrinters` | admin | List all printers |
| GET | `/getPrinter/:printer_id` | admin | Get one printer |
| GET | `/getUserPrinters` | user | Printers you can use |
| GET | `/getOtherUserPrinters/:user_id` | admin | Printers a user can use |
| GET | `/getOtherUserOtherPrinters/:user_id` | admin | Printers a user cannot use |
| POST | `/changePrinterStatus` | user | Set a printer's status |
| POST | `/addPrint` | user | Queue a print job |
| POST | `/endPrint` | user | Finish the current print and start the next one |
| GET | `/getPrints/:printer_id` | user | Prints for a printer |
| GET | `/getUserPrints` | user | Your prints |
| GET | `/getAllPrints` | admin | All prints |
| GET | `/getPrinterPrints/:printer_id` | admin | All prints on a printer |

## Project structure

```
bin/www          server entry point
app.js           Express app, middleware, route mounting
config/          Passport JWT strategy, admin guard and upload storage
controllers/     request handlers
models/          Mongoose schemas
routes/          route definitions
seed.js          creates the first admin user
```

## License

[MIT](LICENSE)
