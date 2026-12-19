-- ============================================================================
-- XOGMAAL MANAGEMENT SYSTEM - ENTERPRISE RELATIONAL MYSQL DATABASE SCHEMA
-- Database Name: xogmaal_management_system
-- Engine: MySQL 8.0+ / InnoDB / UTF8MB4
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `xogmaal_management_system` 
DEFAULT CHARACTER SET utf8mb4 
COLLATE utf8mb4_unicode_ci;

USE `xogmaal_management_system`;

SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. SCHOOLS & BRANCHES & ACADEMIC YEARS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `branches`;
DROP TABLE IF EXISTS `academic_years`;
DROP TABLE IF EXISTS `terms`;
DROP TABLE IF EXISTS `schools`;

CREATE TABLE `schools` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `code` VARCHAR(50) NOT NULL UNIQUE,
  `name` VARCHAR(200) NOT NULL,
  `address` TEXT DEFAULT NULL,
  `phone` VARCHAR(50) DEFAULT NULL,
  `email` VARCHAR(100) DEFAULT NULL,
  `logo_url` TEXT DEFAULT NULL,
  `theme_color` VARCHAR(20) DEFAULT '#5B4BFF',
  `status` ENUM('Active', 'Inactive', 'Suspended') DEFAULT 'Active',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_school_code` (`code`),
  INDEX `idx_school_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `branches` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `code` VARCHAR(50) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `phone` VARCHAR(50) DEFAULT NULL,
  `status` ENUM('Active', 'Inactive') DEFAULT 'Active',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_branches_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `academic_years` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(100) NOT NULL, -- e.g., "2025-2026"
  `start_date` DATE DEFAULT NULL,
  `end_date` DATE DEFAULT NULL,
  `is_current` TINYINT(1) DEFAULT 0,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_acad_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `terms` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `academic_year_id` VARCHAR(100) DEFAULT NULL,
  `name` VARCHAR(100) NOT NULL, -- e.g., "Term 1", "Semester 2"
  `start_date` DATE DEFAULT NULL,
  `end_date` DATE DEFAULT NULL,
  `is_current` TINYINT(1) DEFAULT 0,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_terms_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_terms_acad` FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. ROLES, PERMISSIONS & USERS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `role_permissions`;
DROP TABLE IF EXISTS `permissions`;
DROP TABLE IF EXISTS `users`;
DROP TABLE IF EXISTS `roles`;

CREATE TABLE `roles` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(50) NOT NULL UNIQUE,
  `description` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `permissions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `code` VARCHAR(100) NOT NULL UNIQUE,
  `name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(100) DEFAULT 'General',
  `description` VARCHAR(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `role_permissions` (
  `role_id` INT NOT NULL,
  `permission_id` INT NOT NULL,
  PRIMARY KEY (`role_id`, `permission_id`),
  CONSTRAINT `fk_rp_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rp_perm` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `users` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) DEFAULT 'global',
  `username` VARCHAR(100) NOT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role_id` INT NOT NULL,
  `role_name` VARCHAR(50) NOT NULL DEFAULT 'SchoolAdmin',
  `full_name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(50) DEFAULT NULL,
  `status` ENUM('Active', 'Inactive', 'Blocked') DEFAULT 'Active',
  `refresh_token` TEXT DEFAULT NULL,
  `last_login` DATETIME DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_users_school_user` (`school_id`, `username`),
  INDEX `idx_users_email` (`email`),
  CONSTRAINT `fk_users_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. ACADEMIC STRUCTURE (CLASSES, SECTIONS, SUBJECTS)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `class_subjects`;
DROP TABLE IF EXISTS `subjects`;
DROP TABLE IF EXISTS `sections`;
DROP TABLE IF EXISTS `classes`;

CREATE TABLE `classes` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `section` VARCHAR(50) DEFAULT 'A',
  `numeric_level` INT DEFAULT 1,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_class_school` (`school_id`),
  CONSTRAINT `fk_classes_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `sections` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `class_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(50) NOT NULL,
  `capacity` INT DEFAULT 40,
  CONSTRAINT `fk_sec_class` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `subjects` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `code` VARCHAR(50) DEFAULT NULL,
  `pass_marks` DECIMAL(5,2) DEFAULT '40.00',
  `max_marks` DECIMAL(5,2) DEFAULT '100.00',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_subj_school` (`school_id`),
  CONSTRAINT `fk_subjects_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `class_subjects` (
  `class_id` VARCHAR(100) NOT NULL,
  `subject_id` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`class_id`, `subject_id`),
  CONSTRAINT `fk_cs_class` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cs_subj` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. PEOPLE (TEACHERS, PARENTS, GUARDIANS, STUDENTS, STUDENT_PARENTS)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `student_parents`;
DROP TABLE IF EXISTS `guardians`;
DROP TABLE IF EXISTS `parents`;
DROP TABLE IF EXISTS `students`;
DROP TABLE IF EXISTS `teachers`;

CREATE TABLE `teachers` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `user_id` VARCHAR(100) DEFAULT NULL,
  `teacher_code` VARCHAR(50) DEFAULT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `gender` ENUM('Male', 'Female') DEFAULT 'Male',
  `phone` VARCHAR(50) DEFAULT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `qualification` VARCHAR(150) DEFAULT NULL,
  `specialization` VARCHAR(150) DEFAULT NULL,
  `classes_json` TEXT DEFAULT NULL,
  `subjects_json` TEXT DEFAULT NULL,
  `salary` DECIMAL(10,2) DEFAULT '0.00',
  `status` ENUM('Active', 'Inactive') DEFAULT 'Active',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_teach_school` (`school_id`),
  CONSTRAINT `fk_teach_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_teach_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `parents` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `user_id` VARCHAR(100) DEFAULT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(50) NOT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `occupation` VARCHAR(100) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_parent_school` (`school_id`),
  CONSTRAINT `fk_parents_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_parents_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `guardians` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `relation` VARCHAR(50) DEFAULT 'Guardian',
  `phone` VARCHAR(50) NOT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_guard_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `students` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `user_id` VARCHAR(100) DEFAULT NULL,
  `class_id` VARCHAR(100) DEFAULT NULL,
  `section_id` VARCHAR(100) DEFAULT NULL,
  `parent_id` VARCHAR(100) DEFAULT NULL,
  `guardian_id` VARCHAR(100) DEFAULT NULL,
  `roll_no` VARCHAR(50) DEFAULT NULL,
  `username` VARCHAR(100) DEFAULT NULL,
  `password_hash` VARCHAR(255) DEFAULT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `gender` ENUM('Male', 'Female') DEFAULT 'Male',
  `dob` VARCHAR(50) DEFAULT NULL,
  `place_of_birth` VARCHAR(150) DEFAULT NULL,
  `blood_group` VARCHAR(20) DEFAULT NULL,
  `phone` VARCHAR(50) DEFAULT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `registration_date` DATE DEFAULT NULL,
  `class_name` VARCHAR(100) DEFAULT NULL,
  `fee_amount` DECIMAL(10,2) DEFAULT '0.00',
  `discount` DECIMAL(10,2) DEFAULT '0.00',
  `monthly_fee` DECIMAL(10,2) DEFAULT '0.00',
  `level` VARCHAR(50) DEFAULT NULL,
  `parent_name` VARCHAR(150) DEFAULT NULL,
  `parent_phone` VARCHAR(50) DEFAULT NULL,
  `father_name` VARCHAR(150) DEFAULT NULL,
  `mother_name` VARCHAR(150) DEFAULT NULL,
  `living_with` VARCHAR(150) DEFAULT NULL,
  `face_status` VARCHAR(50) DEFAULT 'Not Captured',
  `fingerprint_status` VARCHAR(50) DEFAULT 'Not Recorded',
  `photo_url` LONGTEXT DEFAULT NULL,
  `status` VARCHAR(50) DEFAULT 'Active',
  `muted_at` DATETIME DEFAULT NULL,
  `muted_by` VARCHAR(150) DEFAULT NULL,
  `suspended_at` DATETIME DEFAULT NULL,
  `suspended_by` VARCHAR(150) DEFAULT NULL,
  `suspension_start_date` DATE DEFAULT NULL,
  `expected_return_date` DATE DEFAULT NULL,
  `status_reason` TEXT DEFAULT NULL,
  `status_notes` TEXT DEFAULT NULL,
  `extra_data` LONGTEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_stud_school` (`school_id`),
  INDEX `idx_stud_class` (`class_id`),
  INDEX `idx_stud_roll` (`roll_no`),
  INDEX `idx_stud_username` (`username`),
  CONSTRAINT `fk_stud_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_stud_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_stud_class` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_stud_parent` FOREIGN KEY (`parent_id`) REFERENCES `parents` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_stud_guardian` FOREIGN KEY (`guardian_id`) REFERENCES `guardians` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `student_parents` (
  `student_id` VARCHAR(100) NOT NULL,
  `parent_id` VARCHAR(100) NOT NULL,
  `relationship` VARCHAR(50) DEFAULT 'Father',
  PRIMARY KEY (`student_id`, `parent_id`),
  CONSTRAINT `fk_sp_stud` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sp_par` FOREIGN KEY (`parent_id`) REFERENCES `parents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. ATTENDANCE (STUDENT_ATTENDANCE, TEACHER_ATTENDANCE, ATTENDANCE LOGS)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `teacher_attendance`;
DROP TABLE IF EXISTS `student_attendance`;
DROP TABLE IF EXISTS `attendance`;

CREATE TABLE `attendance` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `class_id` VARCHAR(100) DEFAULT NULL,
  `date` DATE NOT NULL,
  `status` ENUM('Present', 'Absent', 'Late', 'Excused') DEFAULT 'Present',
  `remarks` VARCHAR(255) DEFAULT NULL,
  `marked_by` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_att_school_date` (`school_id`, `date`),
  INDEX `idx_att_student` (`student_id`),
  CONSTRAINT `fk_att_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_att_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `student_attendance` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `class_id` VARCHAR(100) DEFAULT NULL,
  `date` DATE NOT NULL,
  `status` ENUM('Present', 'Absent', 'Late', 'Excused') DEFAULT 'Present',
  `remarks` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_satt_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_satt_stud` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `teacher_attendance` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `teacher_id` VARCHAR(100) NOT NULL,
  `date` DATE NOT NULL,
  `status` ENUM('Present', 'Absent', 'Late', 'On Leave') DEFAULT 'Present',
  `remarks` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_tatt_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tatt_teach` FOREIGN KEY (`teacher_id`) REFERENCES `teachers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. EXAMS, MARKS, EXAM TYPES, GRADE SYSTEM
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `marks`;
DROP TABLE IF EXISTS `grade_system`;
DROP TABLE IF EXISTS `exams`;
DROP TABLE IF EXISTS `exam_types`;

CREATE TABLE `exam_types` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(100) NOT NULL, -- e.g. "Midterm", "Final Exam", "Monthly Quiz"
  `weight_percentage` DECIMAL(5,2) DEFAULT '100.00',
  CONSTRAINT `fk_extype_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `exams` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `exam_type_id` VARCHAR(100) DEFAULT NULL,
  `name` VARCHAR(150) NOT NULL,
  `term` VARCHAR(50) DEFAULT 'Term 1',
  `start_date` DATE DEFAULT NULL,
  `end_date` DATE DEFAULT NULL,
  `status` ENUM('Scheduled', 'Ongoing', 'Completed') DEFAULT 'Scheduled',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_exam_school` (`school_id`),
  CONSTRAINT `fk_exam_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_exam_type` FOREIGN KEY (`exam_type_id`) REFERENCES `exam_types` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `grade_system` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `grade` VARCHAR(10) NOT NULL, -- A+, A, B, C, D, F
  `mark_from` DECIMAL(5,2) NOT NULL,
  `mark_upto` DECIMAL(5,2) NOT NULL,
  `comment` VARCHAR(100) DEFAULT NULL,
  CONSTRAINT `fk_gs_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `marks` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `exam_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `subject_id` VARCHAR(100) DEFAULT NULL,
  `subject_name` VARCHAR(100) DEFAULT NULL,
  `marks_obtained` DECIMAL(5,2) NOT NULL DEFAULT '0.00',
  `max_marks` DECIMAL(5,2) NOT NULL DEFAULT '100.00',
  `grade` VARCHAR(10) DEFAULT 'F',
  `remarks` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_marks_school_exam` (`school_id`, `exam_id`),
  INDEX `idx_marks_student` (`student_id`),
  CONSTRAINT `fk_marks_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_marks_exam` FOREIGN KEY (`exam_id`) REFERENCES `exams` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_marks_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. FINANCE (FEE CATEGORIES, FEES, PAYMENTS, PAYMENT METHODS, EXPENSES, INCOME, SALARY, PAYROLL)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `payments`;
DROP TABLE IF EXISTS `fees`;
DROP TABLE IF EXISTS `fee_categories`;
DROP TABLE IF EXISTS `payment_methods`;
DROP TABLE IF EXISTS `expenses`;
DROP TABLE IF EXISTS `income`;
DROP TABLE IF EXISTS `finance`;
DROP TABLE IF EXISTS `payroll`;
DROP TABLE IF EXISTS `salary`;

CREATE TABLE `fee_categories` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(100) NOT NULL, -- Tuition, Registration, Exam Fee, Transport
  `description` VARCHAR(255) DEFAULT NULL,
  CONSTRAINT `fk_feecat_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `fees` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `fee_category_id` VARCHAR(100) DEFAULT NULL,
  `title` VARCHAR(150) NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `paid_amount` DECIMAL(10,2) DEFAULT '0.00',
  `due_date` DATE DEFAULT NULL,
  `status` ENUM('Unpaid', 'Partial', 'Paid') DEFAULT 'Unpaid',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_fees_school` (`school_id`),
  INDEX `idx_fees_student` (`student_id`),
  CONSTRAINT `fk_fees_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_fees_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `payment_methods` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(50) NOT NULL UNIQUE,
  `is_active` TINYINT(1) DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `payments` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `fee_id` VARCHAR(100) DEFAULT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `payment_method` VARCHAR(50) DEFAULT 'EVC_Plus',
  `transaction_ref` VARCHAR(100) DEFAULT NULL,
  `phone_number` VARCHAR(50) DEFAULT NULL,
  `status` ENUM('Completed', 'Pending', 'Failed') DEFAULT 'Completed',
  `paid_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_pay_school` (`school_id`),
  INDEX `idx_pay_student` (`student_id`),
  CONSTRAINT `fk_pay_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pay_fee` FOREIGN KEY (`fee_id`) REFERENCES `fees` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pay_student` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `expenses` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `category` VARCHAR(100) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `payment_method` VARCHAR(50) DEFAULT 'Cash',
  `reference_no` VARCHAR(100) DEFAULT NULL,
  `expense_date` DATE NOT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_exp_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `income` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `category` VARCHAR(100) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `payment_method` VARCHAR(50) DEFAULT 'EVC_Plus',
  `reference_no` VARCHAR(100) DEFAULT NULL,
  `income_date` DATE NOT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_inc_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `finance` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `transaction_type` ENUM('Income', 'Expense') NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `transaction_date` DATE NOT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_fin_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `salary` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `teacher_id` VARCHAR(100) NOT NULL,
  `basic_salary` DECIMAL(10,2) NOT NULL,
  `allowances` DECIMAL(10,2) DEFAULT '0.00',
  `deductions` DECIMAL(10,2) DEFAULT '0.00',
  `net_salary` DECIMAL(10,2) NOT NULL,
  `status` ENUM('Active', 'Inactive') DEFAULT 'Active',
  CONSTRAINT `fk_sal_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sal_teach` FOREIGN KEY (`teacher_id`) REFERENCES `teachers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `payroll` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `teacher_id` VARCHAR(100) NOT NULL,
  `month` VARCHAR(20) NOT NULL, -- e.g. "March 2026"
  `amount` DECIMAL(10,2) NOT NULL,
  `payment_method` VARCHAR(50) DEFAULT 'EVC_Plus',
  `payment_date` DATE NOT NULL,
  `status` ENUM('Paid', 'Pending') DEFAULT 'Paid',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_payr_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_payr_teach` FOREIGN KEY (`teacher_id`) REFERENCES `teachers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. LIBRARY (LIBRARY_BOOKS, BOOK_BORROWING)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `book_borrowing`;
DROP TABLE IF EXISTS `library_books`;

CREATE TABLE `library_books` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `author` VARCHAR(150) DEFAULT NULL,
  `isbn` VARCHAR(50) DEFAULT NULL,
  `category` VARCHAR(100) DEFAULT NULL,
  `quantity` INT DEFAULT 1,
  `available_quantity` INT DEFAULT 1,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_lib_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `book_borrowing` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `book_id` VARCHAR(100) NOT NULL,
  `borrower_id` VARCHAR(100) NOT NULL,
  `borrower_type` ENUM('Student', 'Teacher') DEFAULT 'Student',
  `issue_date` DATE NOT NULL,
  `return_date` DATE DEFAULT NULL,
  `actual_return_date` DATE DEFAULT NULL,
  `status` ENUM('Borrowed', 'Returned', 'Overdue') DEFAULT 'Borrowed',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_bb_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_bb_book` FOREIGN KEY (`book_id`) REFERENCES `library_books` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. TRANSPORT (VEHICLES, DRIVERS, ROUTES, TRANSPORT)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `transport`;
DROP TABLE IF EXISTS `routes`;
DROP TABLE IF EXISTS `drivers`;
DROP TABLE IF EXISTS `vehicles`;

CREATE TABLE `vehicles` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `vehicle_number` VARCHAR(50) NOT NULL,
  `model` VARCHAR(100) DEFAULT NULL,
  `capacity` INT DEFAULT 30,
  CONSTRAINT `fk_veh_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `drivers` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `full_name` VARCHAR(150) NOT NULL,
  `license_number` VARCHAR(100) DEFAULT NULL,
  `phone` VARCHAR(50) NOT NULL,
  CONSTRAINT `fk_drv_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `routes` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `route_title` VARCHAR(150) NOT NULL,
  `fare` DECIMAL(10,2) DEFAULT '0.00',
  CONSTRAINT `fk_route_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `transport` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `route_id` VARCHAR(100) DEFAULT NULL,
  `vehicle_id` VARCHAR(100) DEFAULT NULL,
  CONSTRAINT `fk_tr_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tr_stud` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. HOSTEL (HOSTEL, ROOMS)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `rooms`;
DROP TABLE IF EXISTS `hostel`;

CREATE TABLE `hostel` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `type` ENUM('Boys', 'Girls', 'Combined') DEFAULT 'Combined',
  `address` TEXT DEFAULT NULL,
  CONSTRAINT `fk_hst_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `rooms` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `hostel_id` VARCHAR(100) NOT NULL,
  `room_number` VARCHAR(50) NOT NULL,
  `cost_per_bed` DECIMAL(10,2) DEFAULT '0.00',
  `capacity` INT DEFAULT 4,
  CONSTRAINT `fk_room_hostel` FOREIGN KEY (`hostel_id`) REFERENCES `hostel` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 11. COMMUNICATION & CALENDAR (ANNOUNCEMENTS, EVENTS, CALENDAR, NOTIFICATIONS, MESSAGES, SMS_LOGS, EMAIL_LOGS)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `email_logs`;
DROP TABLE IF EXISTS `sms_logs`;
DROP TABLE IF EXISTS `messages`;
DROP TABLE IF EXISTS `notifications`;
DROP TABLE IF EXISTS `calendar`;
DROP TABLE IF EXISTS `events`;
DROP TABLE IF EXISTS `announcements`;

CREATE TABLE `announcements` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `content` TEXT NOT NULL,
  `target_audience` VARCHAR(50) DEFAULT 'All',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_anc_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `events` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `event_date` DATE NOT NULL,
  `description` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_evt_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `calendar` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `start_date` DATETIME NOT NULL,
  `end_date` DATETIME NOT NULL,
  `event_type` VARCHAR(50) DEFAULT 'Holiday',
  CONSTRAINT `fk_cal_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notifications` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `content` TEXT NOT NULL,
  `target_role` VARCHAR(50) DEFAULT 'All',
  `is_read` TINYINT(1) DEFAULT 0,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_notif_school` (`school_id`),
  CONSTRAINT `fk_notif_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `messages` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `sender_id` VARCHAR(100) NOT NULL,
  `receiver_id` VARCHAR(100) NOT NULL,
  `subject` VARCHAR(200) DEFAULT NULL,
  `body` TEXT NOT NULL,
  `is_read` TINYINT(1) DEFAULT 0,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_msg_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `sms_logs` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(50) NOT NULL,
  `message` TEXT NOT NULL,
  `status` ENUM('Sent', 'Failed', 'Pending') DEFAULT 'Sent',
  `sent_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_sms_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `email_logs` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `email` VARCHAR(150) NOT NULL,
  `subject` VARCHAR(200) NOT NULL,
  `body` TEXT NOT NULL,
  `status` ENUM('Sent', 'Failed', 'Pending') DEFAULT 'Sent',
  `sent_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_email_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 12. DOCUMENTS & CARDS (DOCUMENTS, CERTIFICATES, ID_CARDS)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `id_cards`;
DROP TABLE IF EXISTS `certificates`;
DROP TABLE IF EXISTS `documents`;

CREATE TABLE `documents` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `file_url` TEXT NOT NULL,
  `file_type` VARCHAR(50) DEFAULT NULL,
  `uploaded_by` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_doc_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `certificates` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `certificate_type` VARCHAR(100) NOT NULL, -- Leaving, Achievement, Completion
  `issue_date` DATE NOT NULL,
  `content` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_cert_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cert_stud` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `id_cards` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `user_id` VARCHAR(100) NOT NULL,
  `card_number` VARCHAR(100) NOT NULL UNIQUE,
  `qr_code_url` TEXT DEFAULT NULL,
  `issue_date` DATE NOT NULL,
  `expire_date` DATE DEFAULT NULL,
  CONSTRAINT `fk_idc_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 13. SYSTEM SETTINGS, LOGS & BACKUPS (SETTINGS, ACTIVITY_LOGS, AUDIT_LOGS, SYSTEM_LOGS, BACKUPS)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `backups`;
DROP TABLE IF EXISTS `system_logs`;
DROP TABLE IF EXISTS `audit_logs`;
DROP TABLE IF EXISTS `activity_logs`;
DROP TABLE IF EXISTS `settings`;

CREATE TABLE `settings` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `setting_key` VARCHAR(100) NOT NULL,
  `setting_value` TEXT DEFAULT NULL,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `idx_school_key` (`school_id`, `setting_key`),
  CONSTRAINT `fk_set_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `activity_logs` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) DEFAULT NULL,
  `user_id` VARCHAR(100) DEFAULT NULL,
  `username` VARCHAR(100) DEFAULT NULL,
  `action` VARCHAR(150) NOT NULL,
  `details` TEXT DEFAULT NULL,
  `ip_address` VARCHAR(50) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_act_school` (`school_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `audit_logs` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `timestamp` VARCHAR(50) NOT NULL,
  `ip` VARCHAR(50) NOT NULL,
  `user` VARCHAR(100) NOT NULL,
  `role` VARCHAR(50) NOT NULL,
  `action` VARCHAR(100) NOT NULL,
  `status` VARCHAR(20) NOT NULL,
  `details` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `system_logs` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `level` VARCHAR(20) NOT NULL DEFAULT 'INFO',
  `message` TEXT NOT NULL,
  `context` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `backups` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `filename` VARCHAR(255) NOT NULL,
  `file_size` BIGINT DEFAULT 0,
  `backup_type` ENUM('Auto', 'Manual') DEFAULT 'Manual',
  `created_by` VARCHAR(100) DEFAULT 'System',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- END OF DATABASE SCHEMA (Original)
-- ============================================================================

-- ============================================================================
-- PAYMENT & COLLECTION MODULE — EXTENDED SCHEMA
-- Appended additive tables — no existing tables modified
-- ============================================================================

SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 14. PAYMENT PROVIDERS (Modular Provider Registry)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `payment_providers`;
CREATE TABLE `payment_providers` (
  `id` VARCHAR(50) NOT NULL PRIMARY KEY,                   -- 'cash','evc_plus','zaad','sahal',...
  `name` VARCHAR(100) NOT NULL,
  `type` ENUM('cash','mobile','bank','card','online','other') DEFAULT 'other',
  `is_active` TINYINT(1) DEFAULT 1,
  `requires_api` TINYINT(1) DEFAULT 0,
  `api_endpoint` TEXT DEFAULT NULL,
  `api_key` TEXT DEFAULT NULL,                             -- encrypted in production
  `api_secret` TEXT DEFAULT NULL,                          -- encrypted in production
  `icon` VARCHAR(20) DEFAULT '💰',
  `description` VARCHAR(255) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `updated_by` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default providers
INSERT IGNORE INTO `payment_providers` (`id`,`name`,`type`,`is_active`,`requires_api`,`icon`,`description`) VALUES
('cash',         'Cash',           'cash',   1, 0, '💵', 'Cash payment — instant confirmation'),
('evc_plus',     'EVC Plus',       'mobile', 1, 1, '📱', 'EVC Plus mobile money (Hormuud)'),
('zaad',         'Zaad Service',   'mobile', 1, 1, '📲', 'Zaad mobile money (Telesom)'),
('sahal',        'Sahal',          'mobile', 1, 1, '📲', 'Sahal mobile money (Somtel)'),
('bank_transfer','Bank Transfer',  'bank',   1, 0, '🏦', 'Direct bank transfer'),
('card',         'Card Payment',   'card',   0, 1, '💳', 'Debit/Credit card payment'),
('online',       'Online Payment', 'online', 0, 1, '🌐', 'Online payment gateway'),
('mobile_money', 'Mobile Money',   'mobile', 1, 0, '📱', 'Generic mobile money'),
('other',        'Other',          'other',  1, 0, '💰', 'Other payment method');

-- ----------------------------------------------------------------------------
-- 15. PAYMENT TRANSACTIONS (Full Transaction Log)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `payment_transactions`;
CREATE TABLE `payment_transactions` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `transaction_id` VARCHAR(100) NOT NULL UNIQUE,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) DEFAULT NULL,
  `student_name` VARCHAR(150) DEFAULT NULL,
  `customer_id` VARCHAR(100) DEFAULT NULL,
  `customer_name` VARCHAR(150) DEFAULT NULL,
  `fee_id` VARCHAR(100) DEFAULT NULL,
  `fee_type` VARCHAR(100) DEFAULT 'General',
  `description` TEXT DEFAULT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `currency` VARCHAR(10) DEFAULT 'USD',
  `payment_method` VARCHAR(50) NOT NULL,
  `provider_name` VARCHAR(100) DEFAULT NULL,
  `provider_txn_id` VARCHAR(200) DEFAULT NULL,
  `phone` VARCHAR(50) DEFAULT NULL,
  `reference_number` VARCHAR(200) DEFAULT NULL,
  `receipt_number` VARCHAR(100) DEFAULT NULL,
  `status` ENUM('SUCCESS','PENDING','FAILED','CANCELLED','REFUNDED') DEFAULT 'PENDING',
  `idempotency_key` VARCHAR(255) DEFAULT NULL UNIQUE,
  `verified_by` VARCHAR(100) DEFAULT NULL,
  `verified_at` DATETIME DEFAULT NULL,
  `refund_id` VARCHAR(100) DEFAULT NULL,
  `note` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) DEFAULT NULL,
  `created_by_role` VARCHAR(50) DEFAULT NULL,
  INDEX `idx_ptxn_school` (`school_id`),
  INDEX `idx_ptxn_student` (`student_id`),
  INDEX `idx_ptxn_status` (`status`),
  INDEX `idx_ptxn_date` (`created_at`),
  INDEX `idx_ptxn_receipt` (`receipt_number`),
  CONSTRAINT `fk_ptxn_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 16. INVOICES & INVOICE ITEMS (Partial Payment Support)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `invoice_items`;
DROP TABLE IF EXISTS `invoices`;

CREATE TABLE `invoices` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `invoice_number` VARCHAR(50) NOT NULL UNIQUE,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) DEFAULT NULL,
  `student_name` VARCHAR(150) DEFAULT NULL,
  `customer_id` VARCHAR(100) DEFAULT NULL,
  `customer_name` VARCHAR(150) DEFAULT NULL,
  `total_amount` DECIMAL(12,2) NOT NULL,
  `paid_amount` DECIMAL(12,2) DEFAULT '0.00',
  `remaining_amount` DECIMAL(12,2) NOT NULL,
  `status` ENUM('UNPAID','PARTIALLY_PAID','PAID','OVERDUE','CANCELLED') DEFAULT 'UNPAID',
  `due_date` DATE DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) DEFAULT NULL,
  INDEX `idx_inv_school` (`school_id`),
  INDEX `idx_inv_student` (`student_id`),
  INDEX `idx_inv_status` (`status`),
  CONSTRAINT `fk_inv_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `invoice_items` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `invoice_id` VARCHAR(100) NOT NULL,
  `school_id` VARCHAR(100) NOT NULL,
  `description` VARCHAR(255) NOT NULL,
  `fee_type` VARCHAR(100) DEFAULT 'General',
  `qty` DECIMAL(10,2) DEFAULT '1.00',
  `unit_price` DECIMAL(12,2) NOT NULL,
  `subtotal` DECIMAL(12,2) NOT NULL,
  CONSTRAINT `fk_invitem_inv` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 17. RECEIPTS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `receipts`;
CREATE TABLE `receipts` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `receipt_number` VARCHAR(100) NOT NULL UNIQUE,
  `transaction_id` VARCHAR(100) NOT NULL,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) DEFAULT NULL,
  `student_name` VARCHAR(150) DEFAULT NULL,
  `customer_id` VARCHAR(100) DEFAULT NULL,
  `fee_type` VARCHAR(100) DEFAULT 'General',
  `payment_method` VARCHAR(50) NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `currency` VARCHAR(10) DEFAULT 'USD',
  `previous_balance` DECIMAL(12,2) DEFAULT NULL,
  `remaining_balance` DECIMAL(12,2) DEFAULT NULL,
  `received_by` VARCHAR(100) DEFAULT NULL,
  `is_printed` TINYINT(1) DEFAULT 0,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_rcpt_school` (`school_id`),
  INDEX `idx_rcpt_student` (`student_id`),
  CONSTRAINT `fk_rcpt_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 18. REFUNDS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `refunds`;
CREATE TABLE `refunds` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `transaction_id` VARCHAR(100) NOT NULL,
  `original_amount` DECIMAL(12,2) NOT NULL,
  `refund_amount` DECIMAL(12,2) NOT NULL,
  `reason` TEXT NOT NULL,
  `requested_by` VARCHAR(100) NOT NULL,
  `requested_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `status` ENUM('PENDING','APPROVED','REJECTED','PROCESSED') DEFAULT 'PENDING',
  `approved_by` VARCHAR(100) DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `processed_at` DATETIME DEFAULT NULL,
  INDEX `idx_rfnd_school` (`school_id`),
  INDEX `idx_rfnd_txn` (`transaction_id`),
  CONSTRAINT `fk_rfnd_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 19. FINANCIAL ACCOUNTS (Cash Box, EVC Account, Bank Account, etc.)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `financial_accounts`;
CREATE TABLE `financial_accounts` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `type` VARCHAR(50) NOT NULL,                             -- cash, evc_plus, zaad, bank, etc.
  `balance` DECIMAL(14,2) DEFAULT '0.00',
  `status` ENUM('Active','Inactive') DEFAULT 'Active',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) DEFAULT NULL,
  INDEX `idx_facc_school` (`school_id`),
  CONSTRAINT `fk_facc_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 20. LEDGER ENTRIES (Double-Entry Style)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `ledger_entries`;
CREATE TABLE `ledger_entries` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `transaction_id` VARCHAR(100) DEFAULT NULL,
  `school_id` VARCHAR(100) NOT NULL,
  `account` VARCHAR(100) NOT NULL,
  `debit` DECIMAL(12,2) DEFAULT '0.00',
  `credit` DECIMAL(12,2) DEFAULT '0.00',
  `description` VARCHAR(255) DEFAULT NULL,
  `reference` VARCHAR(200) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_led_school` (`school_id`),
  INDEX `idx_led_account` (`account`),
  CONSTRAINT `fk_led_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 21. STUDENT FEE ASSIGNMENTS (Monthly fee schedules per student)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `student_fee_assignments`;
CREATE TABLE `student_fee_assignments` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `student_name` VARCHAR(150) DEFAULT NULL,
  `class_id` VARCHAR(100) DEFAULT NULL,
  `class_name` VARCHAR(100) DEFAULT NULL,
  `fee_type` VARCHAR(100) DEFAULT 'Monthly Tuition',
  `month` VARCHAR(20) NOT NULL,                            -- e.g. 'January 2026'
  `amount` DECIMAL(12,2) NOT NULL,
  `paid_amount` DECIMAL(12,2) DEFAULT '0.00',
  `remaining_balance` DECIMAL(12,2) DEFAULT NULL,
  `status` ENUM('UNPAID','PARTIAL','PAID') DEFAULT 'UNPAID',
  `last_payment_at` DATETIME DEFAULT NULL,
  `due_date` DATE DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `created_by` VARCHAR(100) DEFAULT NULL,
  INDEX `idx_sfa_school` (`school_id`),
  INDEX `idx_sfa_student` (`student_id`),
  CONSTRAINT `fk_sfa_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sfa_student` FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 22. PAYMENT NOTIFICATIONS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `payment_notifications`;
CREATE TABLE `payment_notifications` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `type` VARCHAR(50) DEFAULT 'PAYMENT_SUCCESS',
  `student_id` VARCHAR(100) DEFAULT NULL,
  `student_name` VARCHAR(150) DEFAULT NULL,
  `amount` DECIMAL(12,2) DEFAULT NULL,
  `receipt_number` VARCHAR(100) DEFAULT NULL,
  `message` TEXT NOT NULL,
  `is_sent` TINYINT(1) DEFAULT 0,
  `sent_via` VARCHAR(50) DEFAULT NULL,                     -- SMS, WhatsApp, Email
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_pnotif_school` (`school_id`),
  CONSTRAINT `fk_pnotif_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 23. PAYMENT AUDIT LOGS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `payment_audit_logs`;
CREATE TABLE `payment_audit_logs` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) DEFAULT 'global',
  `action` VARCHAR(100) NOT NULL,
  `details` TEXT DEFAULT NULL,
  `amount` DECIMAL(12,2) DEFAULT NULL,
  `performed_by` VARCHAR(100) DEFAULT NULL,
  `performed_role` VARCHAR(50) DEFAULT NULL,
  `ip_address` VARCHAR(50) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_paudit_school` (`school_id`),
  INDEX `idx_paudit_action` (`action`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- END OF PAYMENT & COLLECTION MODULE SCHEMA
-- ============================================================================

-- ============================================================================
-- PAYROLL & SCHOOL FINANCE MODULE SCHEMA
-- Section 24 onward — Additive only, no existing tables modified
-- ============================================================================

SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 24. PAYROLL SETTINGS (SuperAdmin-controlled per school)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `payroll_settings`;
CREATE TABLE `payroll_settings` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL UNIQUE,
  `is_enabled` TINYINT(1) DEFAULT 1,             -- SuperAdmin can disable payroll for a school
  `require_approval` TINYINT(1) DEFAULT 0,        -- Require SuperAdmin approval for mass payment
  `max_single_payment` DECIMAL(12,2) DEFAULT NULL, -- NULL = no limit
  `max_batch_amount` DECIMAL(12,2) DEFAULT NULL,  -- NULL = no limit
  `allowed_methods` VARCHAR(255) DEFAULT 'cash,evc_plus,zaad,sahal,bank',
  `default_payment_method` VARCHAR(50) DEFAULT 'evc_plus',
  `salary_day` TINYINT DEFAULT 25,               -- Day of month salaries are due
  `notes` TEXT DEFAULT NULL,
  `updated_by` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_pset_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 25. PAYMENT BATCHES (Mass payroll batch records)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `payment_batches`;
CREATE TABLE `payment_batches` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,         -- e.g. BATCH-2026-08-001
  `school_id` VARCHAR(100) NOT NULL,
  `batch_type` ENUM('SALARY','EXPENSE','OTHER') DEFAULT 'SALARY',
  `month` VARCHAR(20) NOT NULL,                   -- e.g. 'August'
  `year` SMALLINT NOT NULL,                       -- e.g. 2026
  `total_recipients` INT DEFAULT 0,
  `total_amount` DECIMAL(14,2) DEFAULT '0.00',
  `paid_amount` DECIMAL(14,2) DEFAULT '0.00',
  `failed_amount` DECIMAL(14,2) DEFAULT '0.00',
  `payment_number` VARCHAR(50) DEFAULT NULL,      -- sender mobile/bank number
  `payment_method` VARCHAR(50) DEFAULT NULL,
  `status` ENUM('PENDING_PROVIDER','PROCESSING','PARTIAL','COMPLETED','FAILED','CANCELLED') DEFAULT 'PENDING_PROVIDER',
  `notes` TEXT DEFAULT NULL,
  `processed_by` VARCHAR(100) NOT NULL,
  `processed_by_role` VARCHAR(50) DEFAULT NULL,
  `approved_by` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `completed_at` DATETIME DEFAULT NULL,
  INDEX `idx_pbatch_school` (`school_id`),
  INDEX `idx_pbatch_month_year` (`school_id`, `month`, `year`),
  CONSTRAINT `fk_pbatch_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 26. SALARY PAYMENTS (Per-teacher per-month payment records)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `salary_payments`;
CREATE TABLE `salary_payments` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `batch_id` VARCHAR(100) DEFAULT NULL,
  `teacher_id` VARCHAR(100) NOT NULL,
  `teacher_name` VARCHAR(150) NOT NULL,
  `teacher_phone` VARCHAR(50) DEFAULT NULL,
  `position` VARCHAR(100) DEFAULT NULL,
  `month` VARCHAR(20) NOT NULL,
  `year` SMALLINT NOT NULL,
  `salary_amount` DECIMAL(12,2) NOT NULL,
  `paid_amount` DECIMAL(12,2) DEFAULT '0.00',
  `payment_number` VARCHAR(50) DEFAULT NULL,      -- recipient's payment number
  `payment_method` VARCHAR(50) DEFAULT 'evc_plus',
  `transaction_id` VARCHAR(100) DEFAULT NULL,     -- from payment provider
  `provider_reference` VARCHAR(200) DEFAULT NULL,
  `status` ENUM('PENDING','READY','PENDING_PROVIDER','PROCESSING','PAID','FAILED','CANCELLED') DEFAULT 'PENDING',
  `failure_reason` TEXT DEFAULT NULL,
  `processed_by` VARCHAR(100) DEFAULT NULL,
  `paid_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- Prevent double salary payment for same teacher same month
  UNIQUE KEY `uk_salary_unique` (`school_id`, `teacher_id`, `month`, `year`),
  INDEX `idx_spay_school` (`school_id`),
  INDEX `idx_spay_batch` (`batch_id`),
  INDEX `idx_spay_teacher` (`teacher_id`),
  INDEX `idx_spay_status` (`status`),
  CONSTRAINT `fk_spay_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 27. SCHOOL COLLECTIONS (Money IN — student fees, registration, etc.)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `school_collections`;
CREATE TABLE `school_collections` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) DEFAULT NULL,
  `student_name` VARCHAR(150) DEFAULT NULL,
  `class_name` VARCHAR(100) DEFAULT NULL,
  `fee_type` VARCHAR(100) NOT NULL,              -- 'Tuition','Registration','Exam','Transport','Other'
  `month` VARCHAR(20) DEFAULT NULL,
  `year` SMALLINT DEFAULT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `payment_number` VARCHAR(50) DEFAULT NULL,     -- payer's number
  `payment_method` VARCHAR(50) DEFAULT 'cash',
  `transaction_id` VARCHAR(100) DEFAULT NULL,
  `receipt_number` VARCHAR(100) DEFAULT NULL,
  `collected_by` VARCHAR(100) DEFAULT NULL,
  `collected_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `notes` TEXT DEFAULT NULL,
  INDEX `idx_scol_school` (`school_id`),
  INDEX `idx_scol_student` (`student_id`),
  INDEX `idx_scol_month` (`school_id`, `month`, `year`),
  CONSTRAINT `fk_scol_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 28. SCHOOL EXPENSES (Money OUT — non-salary expenditures)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `school_expenses`;
CREATE TABLE `school_expenses` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `category` VARCHAR(100) NOT NULL,              -- 'Utilities','Supplies','Maintenance','Other'
  `description` TEXT NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `payment_number` VARCHAR(50) DEFAULT NULL,
  `payment_method` VARCHAR(50) DEFAULT 'cash',
  `receipt_ref` VARCHAR(100) DEFAULT NULL,
  `month` VARCHAR(20) DEFAULT NULL,
  `year` SMALLINT DEFAULT NULL,
  `recorded_by` VARCHAR(100) DEFAULT NULL,
  `expense_date` DATE DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_sexp_school` (`school_id`),
  INDEX `idx_sexp_month` (`school_id`, `month`, `year`),
  CONSTRAINT `fk_sexp_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- END OF PAYROLL & SCHOOL FINANCE MODULE SCHEMA
-- ============================================================================

-- ============================================================================
-- MULTI-TENANT SMS ARCHITECTURE SCHEMA
-- Section 29 onward — Additive only
-- ============================================================================

SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 29. SCHOOL SMS CREDITS & QUOTA
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `school_sms_credits`;
CREATE TABLE `school_sms_credits` (
  `school_id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `monthly_limit` INT DEFAULT 10000,
  `credits_used` INT DEFAULT 0,
  `credits_remaining` INT DEFAULT 10000,
  `is_enabled` TINYINT(1) DEFAULT 1,
  `last_reset_month` VARCHAR(20) DEFAULT NULL,
  `updated_by` VARCHAR(100) DEFAULT NULL,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_smscred_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 30. SMS RECORDS (Multi-tenant Database Logs)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `sms_records`;
CREATE TABLE `sms_records` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `batch_id` VARCHAR(100) DEFAULT NULL,
  `recipient_name` VARCHAR(150) DEFAULT NULL,
  `recipient_role` VARCHAR(50) DEFAULT NULL,            -- 'Parent', 'Student', 'Teacher', 'Staff'
  `phone` VARCHAR(50) NOT NULL,
  `message` TEXT NOT NULL,
  `message_type` VARCHAR(50) DEFAULT 'INDIVIDUAL',      -- 'INDIVIDUAL', 'BULK', 'BROADCAST', 'PARENT', 'STUDENT', 'TEACHER'
  `segments` INT DEFAULT 1,
  `credits_used` INT DEFAULT 1,
  `sender` VARCHAR(100) NOT NULL,
  `status` ENUM('SENT', 'DELIVERED', 'FAILED', 'PENDING') DEFAULT 'SENT',
  `failure_reason` TEXT DEFAULT NULL,
  `provider_ref` VARCHAR(200) DEFAULT NULL,
  `sent_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_smsrec_school` (`school_id`),
  INDEX `idx_smsrec_batch` (`batch_id`),
  INDEX `idx_smsrec_status` (`status`),
  INDEX `idx_smsrec_sent` (`sent_at`),
  CONSTRAINT `fk_smsrec_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 31. SMS AUDIT LOGS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `sms_audit_logs`;
CREATE TABLE `sms_audit_logs` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `user_name` VARCHAR(100) NOT NULL,
  `user_role` VARCHAR(50) NOT NULL,
  `action` VARCHAR(100) NOT NULL,
  `recipient_count` INT DEFAULT 1,
  `credits_used` INT DEFAULT 1,
  `status` VARCHAR(50) DEFAULT 'SUCCESS',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_smsaud_school` (`school_id`),
  CONSTRAINT `fk_smsaud_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 32. SMS PROVIDER CONFIGURATION
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `sms_provider_config`;
CREATE TABLE `sms_provider_config` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `provider_name` VARCHAR(100) DEFAULT 'Hormuud SMS',
  `api_url` VARCHAR(255) DEFAULT '',
  `api_key` VARCHAR(255) DEFAULT '',
  `sender_id` VARCHAR(100) DEFAULT 'XOGMAAL',
  `is_active` TINYINT(1) DEFAULT 1,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 33. SCHOOL LEVEL FEES (Primary, Middle, High School Fee Configurations)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `school_level_fees`;
CREATE TABLE `school_level_fees` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `level_key` ENUM('primary', 'middle', 'high') NOT NULL,
  `monthly_fee` DECIMAL(12,2) NOT NULL DEFAULT '50.00',
  `annual_fee` DECIMAL(12,2) NOT NULL DEFAULT '550.00',
  `registration_fee` DECIMAL(12,2) DEFAULT '30.00',
  `exam_fee` DECIMAL(12,2) DEFAULT '15.00',
  `due_day` INT DEFAULT 1,
  `currency` VARCHAR(10) DEFAULT 'USD',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_school_level` (`school_id`, `level_key`),
  CONSTRAINT `fk_slf_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 34. STUDENT FEE DISCOUNTS & SCHOLARSHIP EXEMPTIONS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `student_fee_discounts`;
CREATE TABLE `student_fee_discounts` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `student_id` VARCHAR(100) NOT NULL,
  `student_name` VARCHAR(150) NOT NULL,
  `reason` ENUM('ORPHAN', 'STAFF_DEPENDENT', 'SCHOLARSHIP', 'SIBLING', 'OTHER') DEFAULT 'ORPHAN',
  `discount_type` ENUM('PERCENTAGE', 'FIXED') DEFAULT 'PERCENTAGE',
  `discount_value` DECIMAL(12,2) NOT NULL DEFAULT '100.00',
  `reason_note` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_sfd_school` (`school_id`),
  INDEX `idx_sfd_student` (`student_id`),
  CONSTRAINT `fk_sfd_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 35. MOBILE PAYMENT VERIFICATIONS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `mobile_payment_verifications`;
CREATE TABLE `mobile_payment_verifications` (
  `id` VARCHAR(100) NOT NULL PRIMARY KEY,
  `school_id` VARCHAR(100) NOT NULL,
  `transaction_ref` VARCHAR(100) NOT NULL,
  `phone_number` VARCHAR(50) DEFAULT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `provider_name` VARCHAR(50) DEFAULT 'EVC_Plus',
  `sender_name` VARCHAR(150) DEFAULT NULL,
  `matched_student_id` VARCHAR(100) DEFAULT NULL,
  `matched_student_name` VARCHAR(150) DEFAULT NULL,
  `status` ENUM('PENDING', 'MATCHED', 'AUTO_CLEARED', 'UNMATCHED') DEFAULT 'PENDING',
  `verified_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_mpv_school` (`school_id`),
  INDEX `idx_mpv_ref` (`transaction_ref`),
  CONSTRAINT `fk_mpv_school` FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- END OF ENTERPRISE FEE MANAGEMENT ARCHITECTURE SCHEMA
-- ============================================================================

