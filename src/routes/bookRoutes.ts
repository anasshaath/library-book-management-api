import { Router } from "express";
import { authenticate, requireAdmin } from "../auth/middleware.js";
import { addBook, editBook, getBook, listBooks, removeBook } from "../controllers/bookController.js";

export const bookRouter = Router();
bookRouter.use(authenticate);
bookRouter.get("/", listBooks);
bookRouter.get("/:id", getBook);
bookRouter.post("/", requireAdmin, addBook);
bookRouter.patch("/:id", requireAdmin, editBook);
bookRouter.delete("/:id", requireAdmin, removeBook);
