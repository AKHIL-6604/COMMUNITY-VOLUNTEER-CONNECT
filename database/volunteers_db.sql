CREATE DATABASE IF NOT EXISTS volunteers_db;
USE volunteers_db;


CREATE TABLE Users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role ENUM('volunteer', 'ngo', 'admin') NOT NULL,
    location VARCHAR(100),
    skills VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE Users
ADD COLUMN phone VARCHAR(20),
ADD COLUMN age INT,
ADD COLUMN gender VARCHAR(10),
ADD COLUMN address TEXT;
ALTER TABLE Users

ADD COLUMN description TEXT,
ADD COLUMN website VARCHAR(255);







CREATE TABLE Opportunities (
    id INT AUTO_INCREMENT PRIMARY KEY,
    ngo_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    location VARCHAR(100),
    skills_required VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ngo_id) REFERENCES Users(id) ON DELETE CASCADE
);
ALTER TABLE Opportunities
ADD COLUMN event_date DATETIME NULL,
ADD COLUMN seats INT DEFAULT 10;



CREATE TABLE Applications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    volunteer_id INT NOT NULL,
    opportunity_id INT NOT NULL,
    status ENUM('Pending', 'Accepted', 'Rejected') DEFAULT 'Pending',
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (volunteer_id) REFERENCES Users(id) ON DELETE CASCADE,
    FOREIGN KEY (opportunity_id) REFERENCES Opportunities(id) ON DELETE CASCADE
);
ALTER TABLE Applications ADD COLUMN notes TEXT NULL;


CREATE TABLE Feedback (
    id INT AUTO_INCREMENT PRIMARY KEY,
    from_user INT NOT NULL,
    to_user INT NOT NULL,
    rating INT CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (from_user) REFERENCES Users(id) ON DELETE CASCADE,
    FOREIGN KEY (to_user) REFERENCES Users(id) ON DELETE CASCADE);
    
    
    INSERT INTO Users (name, email, password, role) 
VALUES ('Test User', 'test@example.com', 'hashedpassword', 'volunteer');
SELECT * FROM Opportunities;
SELECT * FROM Applications;
SELECT * FROM Users;
CREATE TABLE EventPhotos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ngo_id INT NOT NULL,
  filename VARCHAR(255) NOT NULL,
  uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ngo_id) REFERENCES Users(id) ON DELETE CASCADE
);


