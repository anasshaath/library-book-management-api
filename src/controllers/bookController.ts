import type { Request, Response } from "express";
import { createBookSchema, updateBookSchema } from "../schemas/bookSchemas.js";
import * as bookService from "../services/bookService.js";

function sendValidationError(response: Response, issues: unknown): void {
  response.status(400).json({ error: "Invalid input", details: issues });
}

function getId(request: Request): string | undefined {
  const id = request.params.id;
  return typeof id === "string" ? id : undefined;
}

export async function listBooks(_request: Request, response: Response): Promise<void> {
  response.json(await bookService.getAllBooks());
}

export async function getBook(request: Request, response: Response): Promise<void> {
  const id = getId(request);
  const book = id ? await bookService.getBookById(id) : undefined;
  if (!book) { response.status(404).json({ error: "Book not found" }); return; }
  response.json(book);
}

export async function addBook(request: Request, response: Response): Promise<void> {
  const result = createBookSchema.safeParse(request.body);
  if (!result.success) { sendValidationError(response, result.error.issues); return; }
  response.status(201).json(await bookService.createBook(result.data));
}

export async function editBook(request: Request, response: Response): Promise<void> {
  const result = updateBookSchema.safeParse(request.body);
  if (!result.success) { sendValidationError(response, result.error.issues); return; }
  const id = getId(request);
  const book = id ? await bookService.updateBook(id, result.data) : undefined;
  if (!book) { response.status(404).json({ error: "Book not found" }); return; }
  response.json(book);
}

export async function removeBook(request: Request, response: Response): Promise<void> {
  const id = getId(request);
  if (!id || !(await bookService.deleteBook(id))) { response.status(404).json({ error: "Book not found" }); return; }
  response.status(204).send();
}
