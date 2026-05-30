const javaMatch1 = "NoClassDefFoundError".match(/\b([A-Za-z]+(?:Exception|Error))\b/);
console.log('javaMatch1:', javaMatch1 ? javaMatch1[1] : null);

const cppMatch1 = "error: file.hpp:10".match(/error:.*\.(?:cpp|cc|cxx|h|hpp):\d+/);
console.log('cppMatch1:', !!cppMatch1);

const cppMatch2 = "file.hpp:10:5".match(/(\S+\.(?:cpp|cc|cxx|h|hpp)):(\d+)(?::(\d+))?/);
console.log('cppMatch2:', cppMatch2 ? cppMatch2[1] : null);

const phpMatch1 = "in /path/file.php on line 12".match(/\s(in|on line)\s+(.+?\.php)(?:(?:\s+on\s+line\s+|:)(\d+))?/i);
console.log('phpMatch1:', phpMatch1 ? [phpMatch1[2], phpMatch1[3]] : null);

const phpMatch2 = "in /path/file.php:12".match(/\s(in|on line)\s+(.+?\.php)(?:(?:\s+on\s+line\s+|:)(\d+))?/i);
console.log('phpMatch2:', phpMatch2 ? [phpMatch2[2], phpMatch2[3]] : null);
