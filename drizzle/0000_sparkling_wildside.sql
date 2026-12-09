CREATE TABLE `books` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`topic` text NOT NULL,
	`topicKey` text NOT NULL,
	`pages` text NOT NULL,
	`created` integer NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`summarized` integer DEFAULT false NOT NULL,
	`completed` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `books_owner_topic` ON `books` (`owner`,`topicKey`);