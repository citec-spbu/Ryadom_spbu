CREATE TABLE menu_views (
    user_id BIGINT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    item_key TEXT NOT NULL,
    PRIMARY KEY (user_id, item_key)
);
